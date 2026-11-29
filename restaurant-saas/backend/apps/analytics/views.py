from datetime import timedelta

from django.db.models import Count, Sum
from django.db.models.functions import ExtractHour, TruncDate
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.money import ZERO, quantize_money
from apps.orders.models import Order, OrderItem, OrderStatus
from apps.tenants.context import resolve_tenant_context
from apps.tenants.permissions import IsRestaurantManager


class TenantAnalyticsSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsRestaurantManager]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        tenant, _ = resolve_tenant_context(request)
        try:
            days = min(365, max(1, int(request.query_params.get("days", "30"))))
        except ValueError:
            days = 30

        since = timezone.now() - timedelta(days=days)
        base_qs = Order.objects.for_tenant(tenant).filter(created_at__gte=since)

        total_orders = base_qs.count()
        completed_orders = base_qs.filter(status=OrderStatus.SERVED).count()
        cancelled_orders = base_qs.filter(status=OrderStatus.CANCELLED).count()

        revenue_qs = base_qs.exclude(status=OrderStatus.CANCELLED)
        rev_count = revenue_qs.count()
        gross_revenue = quantize_money(revenue_qs.aggregate(total=Sum("total_amount"))["total"] or ZERO)
        avg_order_value = quantize_money(gross_revenue / rev_count) if rev_count > 0 else ZERO

        status_breakdown = list(
            base_qs.values("status").annotate(count=Count("id")).order_by("status")
        )

        daily_raw = (
            revenue_qs.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(orders=Count("id"), revenue=Sum("total_amount"))
            .order_by("day")
        )
        daily_revenue = [
            {
                "date": row["day"].isoformat() if row["day"] else "",
                "orders": row["orders"],
                "revenue": str(quantize_money(row["revenue"] or ZERO)),
            }
            for row in daily_raw
        ]

        top_items_raw = (
            OrderItem.objects.for_tenant(tenant)
            .filter(order__created_at__gte=since)
            .exclude(order__status=OrderStatus.CANCELLED)
            .values("item_name_snapshot")
            .annotate(quantity_sold=Sum("quantity"), revenue=Sum("line_total"))
            .order_by("-quantity_sold", "-revenue")[:8]
        )
        top_items = [
            {
                "item_name": row["item_name_snapshot"],
                "quantity_sold": row["quantity_sold"] or 0,
                "revenue": str(quantize_money(row["revenue"] or ZERO)),
            }
            for row in top_items_raw
        ]

        peak_hours_raw = (
            revenue_qs.annotate(hour=ExtractHour("created_at"))
            .values("hour")
            .annotate(orders=Count("id"))
            .order_by("hour")
        )
        peak_hours = [
            {"hour": int(row["hour"]), "orders": row["orders"]}
            for row in peak_hours_raw
            if row["hour"] is not None
        ]

        return Response(
            {
                "period_days": days,
                "total_orders": total_orders,
                "completed_orders": completed_orders,
                "cancelled_orders": cancelled_orders,
                "gross_revenue": str(gross_revenue),
                "average_order_value": str(avg_order_value),
                "status_breakdown": status_breakdown,
                "daily_revenue": daily_revenue,
                "top_items": top_items,
                "peak_hours": peak_hours,
            }
        )
