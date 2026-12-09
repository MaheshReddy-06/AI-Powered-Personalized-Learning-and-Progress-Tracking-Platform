from django.contrib import admin

from .models import LearningItem, Topic


class TopicInline(admin.TabularInline):
    model = Topic
    extra = 0
    fields = ('title', 'description', 'order')


@admin.register(LearningItem)
class LearningItemAdmin(admin.ModelAdmin):
    list_display = ('title', 'category', 'owner', 'created_at')
    list_filter = ('category', 'created_at')
    search_fields = ('title', 'description', 'owner__username')
    readonly_fields = ('created_at', 'updated_at')
    inlines = [TopicInline]


@admin.register(Topic)
class TopicAdmin(admin.ModelAdmin):
    list_display = ('title', 'learning_item', 'order', 'created_at')
    list_filter = ('learning_item__category',)
    search_fields = ('title', 'description', 'learning_item__title')
    readonly_fields = ('created_at', 'updated_at')
