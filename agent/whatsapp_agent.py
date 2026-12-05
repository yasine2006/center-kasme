#!/usr/bin/env python3
"""Agent WhatsApp local pour The Elite Centre (sans Meta Business).

Le site tourne sur Vercel et ne peut pas garder une session WhatsApp ouverte.
Ce script tourne sur l'ordinateur du centre, lie le WhatsApp du centre comme
"appareil connecte" (QR code, aucune verification Meta, aucun document), puis :

  1. recupere les rappels de paiement dus  -> GET  /api/whatsapp-agent/pending
  2. envoie chaque message avec le WhatsApp lie
  3. enregistre le resultat                -> POST /api/whatsapp-agent/report

Utilisation :
    python whatsapp_agent.py --link      # premiere fois : lier le telephone (QR)
    python whatsapp_agent.py --dry-run   # afficher ce qui serait envoye (aucun envoi)
    python whatsapp_agent.py             # envoyer les rappels dus

La session WhatsApp est conservee dans wa_session.sqlite3 : une seule
liaison suffit tant que le telephone n'est pas deconnecte.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import sys
import threading
import time
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"


def _load_env_file(path: Path) -> None:
    """Minimal .env loader used when python-dotenv is not installed."""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


try:
    from dotenv import load_dotenv

    load_dotenv(ENV_FILE)
except ImportError:  # pragma: no cover - fallback for a bare install
    _load_env_file(ENV_FILE)

APP_URL = (os.getenv("APP_URL") or "https://center-kasme.vercel.app").rstrip("/")
SECRET = (os.getenv("WHATSAPP_AGENT_SECRET") or "").strip()
SESSION_DB = str(BASE_DIR / (os.getenv("WA_SESSION_DB") or "wa_session.sqlite3"))
QR_IMAGE = BASE_DIR / (os.getenv("WA_QR_IMAGE") or "wa_qr.png")
OUTBOX = BASE_DIR / (os.getenv("WA_OUTBOX") or "wa_outbox.jsonl")
MIN_DELAY = float(os.getenv("WA_MIN_DELAY") or "15")
MAX_DELAY = float(os.getenv("WA_MAX_DELAY") or "30")
CONNECT_TIMEOUT = int(os.getenv("WA_CONNECT_TIMEOUT") or "120")
HTTP_TIMEOUT = int(os.getenv("WA_HTTP_TIMEOUT") or "60")


# --------------------------------------------------------------------------
# Petites aides
# --------------------------------------------------------------------------


def log(message: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {message}", flush=True)


def mask(phone: str) -> str:
    phone = str(phone)
    return "*" * max(0, len(phone) - 4) + phone[-4:]


def headers() -> dict[str, str]:
    return {
        "Authorization": f"Bearer {SECRET}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "elite-centre-whatsapp-agent/1.0",
    }


def require_secret() -> bool:
    if SECRET:
        return True
    log("ERREUR : WHATSAPP_AGENT_SECRET est vide. Renseignez agent/.env.")
    return False


# --------------------------------------------------------------------------
# API du site
# --------------------------------------------------------------------------


def api_pending(dry_run: bool) -> dict[str, Any]:
    import requests

    params = {"dryRun": "1"} if dry_run else None
    response = requests.get(
        f"{APP_URL}/api/whatsapp-agent/pending",
        params=params,
        headers=headers(),
        timeout=HTTP_TIMEOUT,
    )
    if response.status_code == 401:
        raise RuntimeError("cle WHATSAPP_AGENT_SECRET refusee par le site (401)")
    if response.status_code == 409:
        raise RuntimeError(
            "le site est en mode WHATSAPP_MODE=live : desactivez l'envoi officiel "
            "avant d'utiliser l'agent local (409)"
        )
    if response.status_code != 200:
        raise RuntimeError(f"HTTP {response.status_code}: {response.text[:300]}")
    return response.json()


def _api_report_once(run_id: str, school_id: int, results: list[dict[str, Any]]) -> dict[str, Any]:
    import requests

    response = requests.post(
        f"{APP_URL}/api/whatsapp-agent/report",
        json={"runId": run_id, "schoolId": school_id, "results": results},
        headers=headers(),
        timeout=HTTP_TIMEOUT,
    )
    if response.status_code == 200:
        return response.json()
    raise RuntimeError(f"HTTP {response.status_code}: {response.text[:300]}")


def api_report(
    run_id: str, school_id: int, results: list[dict[str, Any]], attempts: int = 3
) -> dict[str, Any]:
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            return _api_report_once(run_id, school_id, results)
        except Exception as exc:  # noqa: BLE001 - retried below
            last_error = exc
            if attempt < attempts:
                time.sleep(2 * attempt)
    raise last_error or RuntimeError("rapport impossible")


# --------------------------------------------------------------------------
# File d'attente locale des rapports (si le site est injoignable)
# --------------------------------------------------------------------------


def outbox_load() -> list[dict[str, Any]]:
    if not OUTBOX.exists():
        return []
    entries: list[dict[str, Any]] = []
    for line in OUTBOX.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            entries.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return entries


def outbox_save(entries: list[dict[str, Any]]) -> None:
    tmp = OUTBOX.with_suffix(".tmp")
    payload = "".join(json.dumps(entry, ensure_ascii=False) + "\n" for entry in entries)
    tmp.write_text(payload, encoding="utf-8")
    os.replace(tmp, OUTBOX)


def outbox_add(entry: dict[str, Any]) -> None:
    with OUTBOX.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, ensure_ascii=False) + "\n")


def flush_outbox() -> int:
    """Re-envoie les resultats non transmis. Ne leve jamais."""
    entries = outbox_load()
    if not entries:
        return 0

    groups: dict[tuple[str, int], list[dict[str, Any]]] = {}
    for entry in entries:
        groups.setdefault((entry["runId"], int(entry["schoolId"])), []).append(entry)

    remaining: list[dict[str, Any]] = []
    flushed = 0
    for (run_id, school_id), items in groups.items():
        results = []
        for item in items:
            result: dict[str, Any] = {"invoiceId": item["invoiceId"], "status": item["status"]}
            if item.get("messageId"):
                result["messageId"] = item["messageId"]
            if item.get("error"):
                result["error"] = item["error"]
            results.append(result)
        try:
            api_report(run_id, school_id, results)
            flushed += len(items)
        except Exception as exc:  # noqa: BLE001 - kept for the next run
            log(f"rapport en attente conserve ({len(items)} message(s)) : {exc}")
            remaining.extend(items)

    outbox_save(remaining)
    if flushed:
        log(f"rapports transmis : {flushed}")
    return flushed


def release_claims(runs: list[dict[str, Any]], reason: str) -> None:
    """Libere les factures reservees quand aucun envoi n'a eu lieu."""
    for run in runs:
        messages = run.get("messages") or []
        if not messages:
            continue
        results = [{"invoiceId": message["invoiceId"], "status": "skipped"} for message in messages]
        try:
            api_report(run["runId"], int(run["schoolId"]), results)
        except Exception as exc:  # noqa: BLE001 - claims expire by themselves
            log(f"impossible de liberer les reservations ({reason}) : {exc}")


# --------------------------------------------------------------------------
# WhatsApp (neonize)
# --------------------------------------------------------------------------


class WhatsApp:
    """Connexion WhatsApp via neonize, dans un thread pour rester interruptible."""

    def __init__(self) -> None:
        from neonize.client import NewClient
        from neonize.events import ConnectedEv

        self.client = NewClient(SESSION_DB)
        self.connected = threading.Event()
        self.qr_seen = threading.Event()
        self._qr_opened = False
        self.thread: threading.Thread | None = None

        @self.client.event(ConnectedEv)
        def _on_connected(_client, _event) -> None:  # noqa: ANN001
            self.connected.set()

        self.client.qr(self._on_qr)

    def _on_qr(self, _client, data: bytes) -> None:  # noqa: ANN001
        self.qr_seen.set()
        try:
            import segno

            segno.make_qr(data).save(QR_IMAGE, scale=10, border=2)
            log(f"QR code enregistre : {QR_IMAGE}")
            if not self._qr_opened and os.name == "nt":
                self._qr_opened = True
                try:
                    os.startfile(str(QR_IMAGE))  # type: ignore[attr-defined]
                except OSError:
                    pass
        except Exception as exc:  # noqa: BLE001 - never block the connection
            log(f"QR code indisponible : {exc}")

    def start(self) -> None:
        self.thread = threading.Thread(target=self.client.connect, name="wa-connect", daemon=True)
        self.thread.start()

    def wait_connected(self, timeout: int, abort_on_qr: bool) -> bool:
        deadline = time.time() + timeout
        while time.time() < deadline:
            if self.connected.is_set() or getattr(self.client, "connected", False):
                return True
            if abort_on_qr and self.qr_seen.is_set():
                return False
            time.sleep(0.5)
        return self.connected.is_set() or getattr(self.client, "connected", False)

    def close(self) -> None:
        try:
            self.client.stop()
        except Exception:  # noqa: BLE001 - best effort
            pass
        if self.thread is not None:
            self.thread.join(timeout=15)


# --------------------------------------------------------------------------
# Commandes
# --------------------------------------------------------------------------


def cmd_link() -> int:
    log("Connexion a WhatsApp...")
    log("Ouvrez WhatsApp sur le telephone du centre > Appareils connectes > Connecter un appareil.")
    wa = WhatsApp()
    wa.start()
    if wa.wait_connected(timeout=300, abort_on_qr=False):
        wa.close()
        log("Appareil lie. La session est enregistree, vous pouvez lancer les envois.")
        return 0
    wa.close()
    log("Echec : le QR code n'a pas ete scanne a temps. Relancez --link.")
    return 1


def cmd_send(dry_run: bool) -> int:
    if not require_secret():
        return 2

    if not dry_run:
        log("Transmission des rapports en attente...")
        flush_outbox()

    try:
        payload = api_pending(dry_run)
    except Exception as exc:  # noqa: BLE001
        log(f"Impossible de recuperer les rappels : {exc}")
        return 1

    runs: list[dict[str, Any]] = payload.get("runs") or []
    total = sum(len(run.get("messages") or []) for run in runs)
    for run in runs:
        error = run.get("error")
        if error:
            log(f"Ecole {run.get('schoolId')} : {error}")
        if (run.get("due") or 0) > len(run.get("messages") or []):
            log(
                f"Ecole {run.get('schoolId')} : {run['due']} rappel(s) dus, "
                f"{len(run.get('messages') or [])} dans cette execution "
                "(le reste sera pris au prochain passage)."
            )

    if dry_run:
        for run in runs:
            for message in run.get("messages") or []:
                log(f"[dry-run] {mask(message['to'])} : {message['preview']}")
        log(f"Dry-run : {total} message(s) seraient envoyes. Rien n'a ete envoye.")
        return 0

    if total == 0:
        log("Aucun rappel a envoyer aujourd'hui.")
        return 0

    wa = WhatsApp()
    wa.start()
    if not wa.wait_connected(CONNECT_TIMEOUT, abort_on_qr=True):
        wa.close()
        log("WhatsApp n'est pas connecte. Lancez d'abord : python whatsapp_agent.py --link")
        release_claims(runs, "not_connected")
        return 1

    log(f"Connecte. {total} message(s) a envoyer (delai {MIN_DELAY:.0f}-{MAX_DELAY:.0f}s).")
    sent = 0
    failed = 0
    processed = 0

    try:
        for run in runs:
            run_id = run["runId"]
            school_id = int(run["schoolId"])
            for message in run.get("messages") or []:
                if processed:
                    time.sleep(random.uniform(MIN_DELAY, MAX_DELAY))
                processed += 1

                phone = str(message["to"])
                try:
                    response = wa.client.send_message(phone, message["preview"])
                    message_id = str(getattr(response, "ID", "") or "") or None
                    result: dict[str, Any] = {"status": "sent", "messageId": message_id}
                    sent += 1
                    log(f"envoye a {mask(phone)}")
                except Exception as exc:  # noqa: BLE001 - keep going
                    result = {"status": "failed", "error": str(exc)[:500]}
                    failed += 1
                    log(f"echec pour {mask(phone)} : {exc}")

                outbox_add(
                    {
                        "runId": run_id,
                        "schoolId": school_id,
                        "invoiceId": message["invoiceId"],
                        **result,
                    }
                )
                flush_outbox()
    finally:
        wa.close()

    log(f"Termine : {sent} envoye(s), {failed} echec(s).")
    return 0 if failed == 0 else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Agent WhatsApp local du centre")
    parser.add_argument("--link", action="store_true", help="lier le telephone (QR code) puis quitter")
    parser.add_argument("--dry-run", action="store_true", help="afficher les messages sans envoyer")
    args = parser.parse_args()

    if args.link:
        return cmd_link()
    return cmd_send(dry_run=args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
