from rest_framework.response import Response
from rest_framework.views import exception_handler


def custom_exception_handler(exc, context):
    """Return consistent structured JSON errors across all endpoints."""
    response = exception_handler(exc, context)
    if response is None:
        return None

    detail = response.data
    code = getattr(exc, "default_code", "error")
    if isinstance(detail, dict) and "detail" in detail:
        message = str(detail["detail"])
        errors = {k: v for k, v in detail.items() if k != "detail"} or None
    elif isinstance(detail, list):
        message = str(detail[0]) if detail else "Validation error."
        errors = detail
    elif isinstance(detail, dict):
        message = "Validation failed."
        errors = detail
    else:
        message = str(detail)
        errors = None

    payload = {
        "error": {
            "code": str(code),
            "message": message,
            "status_code": response.status_code,
        }
    }
    if errors is not None:
        payload["error"]["details"] = errors

    return Response(payload, status=response.status_code, headers=response.headers)
