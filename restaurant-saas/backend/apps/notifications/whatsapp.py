from dataclasses import dataclass, field
from typing import Any

import httpx
from django.conf import settings


@dataclass
class WhatsAppSendResult:
    status: str  # "SENT" | "FAILED" | "SKIPPED"
    retryable: bool = False
    provider_message_id: str = ""
    request_payload: dict[str, Any] = field(default_factory=dict)
    response_payload: dict[str, Any] = field(default_factory=dict)
    error_message: str = ""


def is_whatsapp_globally_configured() -> bool:
    return bool(
        settings.WHATSAPP_ENABLED
        and settings.WHATSAPP_PHONE_NUMBER_ID
        and settings.WHATSAPP_ACCESS_TOKEN
    )


def build_order_alert_payload(
    *,
    recipient: str,
    template_name: str,
    language_code: str,
    order_number: str,
    table_number: str,
    total_amount: str,
    currency_symbol: str,
) -> dict[str, Any]:
    return {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": recipient,
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": language_code},
            "components": [
                {
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": order_number},
                        {"type": "text", "text": table_number},
                        {"type": "text", "text": f"{currency_symbol}{total_amount}"},
                    ],
                }
            ],
        },
    }


class WhatsAppCloudClient:
    """Thin configurable client for Meta WhatsApp Cloud API."""

    def send_template_message(
        self,
        *,
        recipient: str,
        template_name: str,
        order_number: str,
        table_number: str,
        total_amount: str,
        currency_symbol: str,
    ) -> WhatsAppSendResult:
        if not recipient:
            return WhatsAppSendResult(
                status="SKIPPED",
                retryable=False,
                error_message="No recipient WhatsApp phone number configured.",
            )

        if not is_whatsapp_globally_configured():
            return WhatsAppSendResult(
                status="SKIPPED",
                retryable=False,
                error_message=(
                    "Meta WhatsApp Cloud API is not configured. Set WHATSAPP_ENABLED=true, "
                    "WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_ACCESS_TOKEN in environment variables."
                ),
            )

        payload = build_order_alert_payload(
            recipient=recipient,
            template_name=template_name or settings.WHATSAPP_DEFAULT_TEMPLATE_NAME,
            language_code=settings.WHATSAPP_DEFAULT_LANGUAGE_CODE,
            order_number=order_number,
            table_number=table_number,
            total_amount=total_amount,
            currency_symbol=currency_symbol,
        )

        base_url = settings.WHATSAPP_API_BASE_URL.rstrip("/")
        url = f"{base_url}/{settings.WHATSAPP_API_VERSION}/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
        headers = {
            "Authorization": f"Bearer {settings.WHATSAPP_ACCESS_TOKEN}",
            "Content-Type": "application/json",
        }

        try:
            with httpx.Client(timeout=settings.WHATSAPP_REQUEST_TIMEOUT_SECONDS) as client:
                resp = client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            return WhatsAppSendResult(
                status="FAILED",
                retryable=True,
                request_payload=payload,
                error_message=f"WhatsApp API request timed out: {exc}",
            )
        except httpx.HTTPError as exc:
            return WhatsAppSendResult(
                status="FAILED",
                retryable=True,
                request_payload=payload,
                error_message=f"WhatsApp API transport error: {exc}",
            )

        try:
            resp_json = resp.json()
        except Exception:
            resp_json = {"raw_text": resp.text[:500]}

        if 200 <= resp.status_code < 300:
            messages = resp_json.get("messages") or []
            msg_id = messages[0].get("id", "") if messages and isinstance(messages[0], dict) else ""
            return WhatsAppSendResult(
                status="SENT",
                retryable=False,
                provider_message_id=msg_id,
                request_payload=payload,
                response_payload=resp_json,
            )

        retryable = resp.status_code >= 500 or resp.status_code == 429
        err_msg = (
            resp_json.get("error", {}).get("message")
            if isinstance(resp_json.get("error"), dict)
            else f"HTTP {resp.status_code}"
        )
        return WhatsAppSendResult(
            status="FAILED",
            retryable=retryable,
            request_payload=payload,
            response_payload=resp_json,
            error_message=str(err_msg or f"HTTP {resp.status_code}"),
        )
