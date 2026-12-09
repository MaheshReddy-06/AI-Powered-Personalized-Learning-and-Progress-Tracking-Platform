from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


class TopicCompletion(models.Model):
    """Historical record of a student completing a topic on a specific date."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='topic_completions',
    )
    topic = models.ForeignKey(
        'learning.Topic',
        on_delete=models.CASCADE,
        related_name='completions',
    )
    completed_date = models.DateField(default=timezone.localdate)
    notes = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-completed_date', '-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'topic', 'completed_date'],
                name='unique_topic_completion_per_user_date',
            ),
        ]
        indexes = [
            models.Index(fields=['user', 'completed_date']),
            models.Index(fields=['user', 'topic']),
        ]

    def clean(self):
        super().clean()
        if (
            self.topic_id
            and self.user_id
            and self.topic.learning_item.owner_id != self.user_id
        ):
            raise ValidationError(
                'You can only record completions for your own learning topics.'
            )

    def __str__(self):
        return (
            f'{self.user.username} completed {self.topic.title} '
            f'on {self.completed_date}'
        )
