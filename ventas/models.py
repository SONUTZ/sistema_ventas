from django.db import models
from .payments import PAYMENT_METHODS

class Tenant(models.Model):
    id = models.CharField(primary_key=True, max_length=80)
    name = models.CharField(max_length=200)
    category = models.CharField(max_length=100)
    status = models.CharField(max_length=10, default='active')
    class Meta:
        db_table = 'tenants'
        constraints = [models.CheckConstraint(condition=models.Q(status__in=['active', 'paused']), name='tenant_status_valid')]

class Register(models.Model):
    id = models.CharField(primary_key=True, max_length=80)
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT)
    name = models.CharField(max_length=100)
    sequence = models.PositiveIntegerField(default=0)
    class Meta:
        db_table = 'registers'

class User(models.Model):
    id = models.CharField(primary_key=True, max_length=80)
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=200)
    role = models.CharField(max_length=10)
    tenant = models.ForeignKey(Tenant, null=True, on_delete=models.PROTECT)
    register = models.ForeignKey(Register, null=True, on_delete=models.PROTECT)
    salt = models.CharField(max_length=100, blank=True)
    password_hash = models.CharField(max_length=256)
    class Meta:
        db_table = 'users'
        constraints = [models.CheckConstraint(condition=models.Q(role__in=['provider', 'admin', 'cashier']), name='user_role_valid')]

class Session(models.Model):
    hash = models.CharField(primary_key=True, max_length=64)
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    expires = models.BigIntegerField()
    class Meta:
        db_table = 'sessions'

class Product(models.Model):
    id = models.CharField(primary_key=True, max_length=80)
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT)
    sku = models.CharField(max_length=80)
    barcode = models.CharField(max_length=80)
    name = models.CharField(max_length=200)
    category = models.CharField(max_length=100)
    price = models.PositiveIntegerField()
    stock = models.PositiveIntegerField()
    low_stock = models.PositiveIntegerField(default=5)
    unit = models.CharField(max_length=30)
    icon = models.CharField(max_length=30)
    active = models.IntegerField(default=1)
    class Meta:
        db_table = 'products'
        constraints = [models.UniqueConstraint(fields=['tenant', 'sku'], name='product_tenant_sku'), models.CheckConstraint(condition=models.Q(price__gt=0), name='product_price_positive')]

class Sale(models.Model):
    id = models.CharField(primary_key=True, max_length=80)
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT)
    register = models.ForeignKey(Register, on_delete=models.PROTECT)
    operator = models.ForeignKey(User, on_delete=models.PROTECT)
    number = models.CharField(max_length=40)
    created_at = models.CharField(max_length=40)
    payment = models.CharField(max_length=20, choices=list(PAYMENT_METHODS.items()))
    status = models.CharField(max_length=10)
    total = models.PositiveIntegerField()
    received = models.PositiveIntegerField()
    change = models.PositiveIntegerField()
    version = models.PositiveIntegerField(default=1)
    note = models.TextField(null=True)
    order_json = models.TextField(null=True)
    billing_json = models.TextField(null=True)
    class Meta:
        db_table = 'sales'
        constraints = [models.UniqueConstraint(fields=['register', 'number'], name='sale_register_number')]

class SaleLine(models.Model):
    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name='lines')
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    name = models.CharField(max_length=200)
    quantity = models.PositiveIntegerField()
    unit_price = models.PositiveIntegerField()
    line_total = models.PositiveIntegerField()
    class Meta:
        db_table = 'sale_lines'
        constraints = [models.UniqueConstraint(fields=['sale', 'product'], name='sale_product_unique'), models.CheckConstraint(condition=models.Q(quantity__gt=0), name='line_quantity_positive')]

class Operation(models.Model):
    tenant_id = models.CharField(max_length=80)
    key = models.CharField(max_length=80)
    request_hash = models.CharField(max_length=64)
    sale = models.ForeignKey(Sale, on_delete=models.PROTECT)
    class Meta:
        db_table = 'operations'
        constraints = [models.UniqueConstraint(fields=['tenant_id', 'key'], name='operation_tenant_key')]

class DocumentSequence(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT)
    kind = models.CharField(max_length=10)
    sequence = models.PositiveIntegerField(default=0)
    class Meta:
        db_table = 'document_sequences'
        constraints = [models.UniqueConstraint(fields=['tenant', 'kind'], name='document_tenant_kind')]

class StockMove(models.Model):
    id = models.CharField(primary_key=True, max_length=80)
    tenant_id = models.CharField(max_length=80)
    product_id = models.CharField(max_length=80)
    delta = models.IntegerField()
    reason = models.TextField()
    actor = models.CharField(max_length=200)
    created_at = models.CharField(max_length=40)
    sale_id = models.CharField(max_length=80, null=True)
    class Meta:
        db_table = 'stock_moves'

class Outbox(models.Model):
    tenant_id = models.CharField(max_length=80)
    entity_id = models.CharField(max_length=80)
    version = models.PositiveIntegerField()
    payload = models.TextField()
    status = models.CharField(max_length=10, default='pending')
    attempts = models.PositiveIntegerField(default=0)
    error = models.TextField(null=True)
    created_at = models.CharField(max_length=40)
    class Meta:
        db_table = 'outbox'
        constraints = [models.UniqueConstraint(fields=['entity_id', 'version'], name='outbox_entity_version')]

class Audit(models.Model):
    tenant_id = models.CharField(max_length=80, null=True)
    action = models.CharField(max_length=80)
    actor = models.CharField(max_length=200)
    details = models.TextField()
    created_at = models.CharField(max_length=40)
    class Meta:
        db_table = 'audit'

class Setting(models.Model):
    key = models.CharField(primary_key=True, max_length=100)
    value = models.TextField()
    class Meta:
        db_table = 'settings'

class OfflineOrder(models.Model):
    key = models.CharField(primary_key=True, max_length=80)
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT)
    user = models.ForeignKey(User, on_delete=models.PROTECT)
    register = models.ForeignKey(Register, on_delete=models.PROTECT)
    payload = models.JSONField()
    payload_hash = models.CharField(max_length=64)
    created_at = models.CharField(max_length=40)
    status = models.CharField(max_length=12, default='pending')
    sale = models.OneToOneField(Sale, null=True, on_delete=models.PROTECT)
    class Meta:
        db_table = 'offline_orders'
        constraints = [models.CheckConstraint(condition=models.Q(status__in=['pending','converted']), name='offline_order_status_valid')]
