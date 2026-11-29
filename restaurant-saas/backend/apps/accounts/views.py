from django.conf import settings
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.audit.services import record_audit_log

from .serializers import (
    ChangePasswordSerializer,
    LoginSerializer,
    RefreshSerializer,
    UserProfileSerializer,
)


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    max_age = int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds())
    response.set_cookie(
        key=settings.JWT_REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=max_age,
        httponly=True,
        secure=settings.JWT_REFRESH_COOKIE_SECURE,
        samesite=settings.JWT_REFRESH_COOKIE_SAMESITE,
        path="/api/v1/auth/",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.JWT_REFRESH_COOKIE_NAME,
        path="/api/v1/auth/",
        samesite=settings.JWT_REFRESH_COOKIE_SAMESITE,
    )


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get_authenticate_header(self, request):
        return 'Bearer realm="api"'

    @extend_schema(request=LoginSerializer, responses={200: UserProfileSerializer})
    def post(self, request):
        serializer = LoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]

        refresh = RefreshToken.for_user(user)
        access_token = str(refresh.access_token)

        record_audit_log(
            action="auth.login",
            resource_type="User",
            resource_id=user.id,
            actor=user,
            request=request,
        )

        response = Response(
            {
                "access": access_token,
                "user": UserProfileSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )
        _set_refresh_cookie(response, str(refresh))
        return response


class RefreshTokenView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=RefreshSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        raw_token = request.COOKIES.get(settings.JWT_REFRESH_COOKIE_NAME)
        if not raw_token:
            raw_token = request.data.get("refresh") if isinstance(request.data, dict) else None

        if not raw_token:
            response = Response(
                {"error": {"code": "not_authenticated", "message": "Refresh token missing.", "status_code": 401}},
                status=status.HTTP_401_UNAUTHORIZED,
            )
            _clear_refresh_cookie(response)
            return response

        try:
            old_refresh = RefreshToken(raw_token)
            user_id = old_refresh.get("user_id")
            from .models import User

            user = User.objects.filter(id=user_id, is_active=True).first()
            if user is None:
                raise TokenError("User not found or inactive.")

            # Blacklist rotated refresh token and issue a fresh pair
            if hasattr(old_refresh, "blacklist"):
                old_refresh.blacklist()
            new_refresh = RefreshToken.for_user(user)
            response = Response(
                {"access": str(new_refresh.access_token)},
                status=status.HTTP_200_OK,
            )
            _set_refresh_cookie(response, str(new_refresh))
            return response
        except TokenError:
            response = Response(
                {"error": {"code": "token_not_valid", "message": "Refresh token is invalid or expired.", "status_code": 401}},
                status=status.HTTP_401_UNAUTHORIZED,
            )
            _clear_refresh_cookie(response)
            return response


class LogoutView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=RefreshSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        raw_token = request.COOKIES.get(settings.JWT_REFRESH_COOKIE_NAME)
        if not raw_token and isinstance(request.data, dict):
            raw_token = request.data.get("refresh")

        if raw_token:
            try:
                token = RefreshToken(raw_token)
                if hasattr(token, "blacklist"):
                    token.blacklist()
            except TokenError:
                pass

        response = Response({"detail": "Logged out successfully."}, status=status.HTTP_200_OK)
        _clear_refresh_cookie(response)
        return response


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: UserProfileSerializer})
    def get(self, request):
        return Response(UserProfileSerializer(request.user).data)

    @extend_schema(request=UserProfileSerializer, responses={200: UserProfileSerializer})
    def patch(self, request):
        serializer = UserProfileSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=ChangePasswordSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password", "updated_at"])
        record_audit_log(
            action="auth.password_changed",
            resource_type="User",
            resource_id=request.user.id,
            actor=request.user,
            request=request,
        )
        return Response({"detail": "Password updated successfully."})
