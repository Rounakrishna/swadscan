import uuid

from django.db import models


class UUIDModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class TenantQuerySet(models.QuerySet):
    def for_tenant(self, restaurant):
        restaurant_id = getattr(restaurant, "pk", restaurant)
        return self.filter(restaurant_id=restaurant_id)


class TenantManager(models.Manager):
    def get_queryset(self):
        return TenantQuerySet(self.model, using=self._db)

    def for_tenant(self, restaurant):
        return self.get_queryset().for_tenant(restaurant)


class TenantScopedModel(UUIDModel, TimeStampedModel):
    """Abstract base for all restaurant-owned models enforcing tenant scoping."""

    restaurant = models.ForeignKey(
        "tenants.Restaurant",
        on_delete=models.CASCADE,
        related_name="%(app_label)s_%(class)s_records",
        db_index=True,
    )

    objects = TenantManager()

    class Meta:
        abstract = True
