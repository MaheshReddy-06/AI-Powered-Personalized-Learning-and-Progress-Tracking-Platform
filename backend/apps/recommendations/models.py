from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models.functions import Lower

from apps.learning.models import LearningCategory, LearningItem


class RecommendationStatus(models.TextChoices):
    PENDING = 'pending', 'Pending'
    ACCEPTED = 'accepted', 'Accepted'
    DISMISSED = 'dismissed', 'Dismissed'


class Recommendation(models.Model):
    """AI-suggested learning area for a student."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='recommendations',
    )
    recommended_title = models.CharField(max_length=150)
    category = models.CharField(
        max_length=32,
        choices=LearningCategory.choices,
        default=LearningCategory.OTHER,
    )
    explanation = models.TextField(blank=True, default='')
    relevance_score = models.FloatField(
        default=0.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
    )
    status = models.CharField(
        max_length=16,
        choices=RecommendationStatus.choices,
        default=RecommendationStatus.PENDING,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-relevance_score', '-created_at']
        constraints = [
            models.UniqueConstraint(
                Lower('recommended_title'),
                'user',
                name='unique_recommendation_title_per_user',
            ),
            models.CheckConstraint(
                condition=models.Q(
                    relevance_score__gte=0.0,
                    relevance_score__lte=1.0,
                ),
                name='recommendation_relevance_score_between_0_and_1',
            ),
        ]
        indexes = [
            models.Index(fields=['user', 'status']),
            models.Index(fields=['user', '-relevance_score']),
        ]

    def clean(self):
        super().clean()
        if not self.recommended_title or not self.recommended_title.strip():
            raise ValidationError(
                {'recommended_title': 'Recommended title cannot be blank.'}
            )
        self.recommended_title = self.recommended_title.strip()
        if (
            self.user_id
            and self.status == RecommendationStatus.PENDING
            and LearningItem.objects.filter(
                owner_id=self.user_id,
                title__iexact=self.recommended_title,
            ).exists()
        ):
            raise ValidationError(
                {
                    'recommended_title': (
                        'Cannot recommend a learning area the user already has.'
                    )
                }
            )

    def __str__(self):
        return (
            f'{self.recommended_title} ({self.get_status_display()}) '
            f'for {self.user.username}'
        )
