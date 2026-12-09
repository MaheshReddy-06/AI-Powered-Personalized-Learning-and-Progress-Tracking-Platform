from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models.functions import Lower


class LearningCategory(models.TextChoices):
    TECHNOLOGY = 'technology', 'Programming & Technology'
    ACADEMIC = 'academic', 'Academic Subjects'
    LANGUAGES = 'languages', 'Languages'
    ART = 'art', 'Art & Drawing'
    MUSIC = 'music', 'Music & Instruments'
    SPORTS = 'sports', 'Sports & Fitness'
    HOBBIES = 'hobbies', 'Hobbies'
    PROFESSIONAL = 'professional', 'Professional & Personal Development'
    OTHER = 'other', 'Other'


class LearningItem(models.Model):
    """A learning title created manually by a student."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='learning_items',
    )
    title = models.CharField(max_length=150)
    category = models.CharField(
        max_length=32,
        choices=LearningCategory.choices,
        default=LearningCategory.OTHER,
    )
    description = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                Lower('title'),
                'owner',
                name='unique_learning_item_title_per_owner',
            ),
        ]
        indexes = [
            models.Index(fields=['owner', 'category']),
            models.Index(fields=['owner', '-created_at']),
        ]

    def clean(self):
        super().clean()
        if not self.title or not self.title.strip():
            raise ValidationError({'title': 'Learning title cannot be blank.'})
        self.title = self.title.strip()

    def __str__(self):
        return f'{self.title} ({self.get_category_display()})'


class Topic(models.Model):
    """A specific topic under a student's LearningItem."""

    learning_item = models.ForeignKey(
        LearningItem,
        on_delete=models.CASCADE,
        related_name='topics',
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default='')
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order', 'created_at', 'id']
        indexes = [
            models.Index(fields=['learning_item', 'order']),
        ]

    def __str__(self):
        return f'{self.learning_item.title} - {self.title}'
