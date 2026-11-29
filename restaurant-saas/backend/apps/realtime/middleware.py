from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User


@database_sync_to_async
def _get_user_from_token(raw_token: str):
    try:
        validated = AccessToken(raw_token)
        user_id = validated.get("user_id")
        if not user_id:
            return AnonymousUser()
        user = User.objects.filter(id=user_id, is_active=True).first()
        return user if user is not None else AnonymousUser()
    except TokenError:
        return AnonymousUser()


class JWTWebsocketAuthMiddleware:
    """Authenticate WebSocket connections via ?token=<jwt> or Authorization: Bearer header."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        token = None
        query_string = scope.get("query_string", b"").decode("utf-8")
        if query_string:
            params = parse_qs(query_string)
            token_list = params.get("token")
            if token_list:
                token = token_list[0]

        if not token:
            for header_name, header_val in scope.get("headers", []):
                if header_name == b"authorization":
                    decoded = header_val.decode("utf-8")
                    if decoded.lower().startswith("bearer "):
                        token = decoded.split(" ", 1)[1].strip()
                    break

        scope["user"] = await _get_user_from_token(token) if token else AnonymousUser()
        return await self.inner(scope, receive, send)
