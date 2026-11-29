from typing import Any

from .models import AuditLog


def get_client_ip(request) -> str | None:
    if request is None:
        return None
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def record_audit_log(
    *,
    action: str,
    resource_type: str,
    resource_id: Any = "",
    restaurant=None,
    actor=None,
    metadata: dict[str, Any] | None = None,
    request=None,
) -> AuditLog:
    actor_user = actor if (actor is not None and getattr(actor, "is_authenticated", False)) else None
    actor_email = getattr(actor_user, "email", "") if actor_user else ""
    return AuditLog.objects.create(
        restaurant=restaurant,
        actor=actor_user,
        actor_email_snapshot=actor_email,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id else "",
        metadata=metadata or {},
        ip_address=get_client_ip(request),
    )
