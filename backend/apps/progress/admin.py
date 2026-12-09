from django.contrib import admin

from .models import TopicCompletion


@admin.register(TopicCompletion)
class TopicCompletionAdmin(admin.ModelAdmin):
    list_display = ('user', 'topic', 'completed_date', 'created_at')
    list_filter = ('completed_date',)
    search_fields = ('user__username', 'topic__title', 'topic__learning_item__title')
    readonly_fields = ('created_at',)
