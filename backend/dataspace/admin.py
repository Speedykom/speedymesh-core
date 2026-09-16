from django.contrib import admin

from .models import DataspacePublication


@admin.register(DataspacePublication)
class DataspacePublicationAdmin(admin.ModelAdmin):
    list_display = ["id", "data_product", "dataspace_id", "status", "visibility", "published_by", "published_at"]
    list_filter = ["status", "visibility"]
    search_fields = ["dataspace_id", "data_product__name"]
    readonly_fields = ["id", "published_at"]
