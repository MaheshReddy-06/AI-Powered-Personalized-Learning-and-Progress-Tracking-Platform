from django.contrib import admin

from .models import Recommendation


@admin.register(Recommendation)
class RecommendationAdmin(admin.ModelAdmin):
    list_display = (
        'recommended_title',
        'category',
        'user',
        'status',
        'relevance_score',
        'created_at',
    )
    list_filter = ('status', 'category', 'created_at')
    search_fields = ('recommended_title', 'explanation', 'user__username')
    readonly_fields = ('created_at', 'updated_at')
