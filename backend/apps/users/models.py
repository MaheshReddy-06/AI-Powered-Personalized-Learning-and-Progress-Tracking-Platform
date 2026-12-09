from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models


class UserProfile(models.Model):
    """Extended profile data for Django's built-in User model."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='profile',
    )
    display_name = models.CharField(max_length=120, blank=True, default='')
    profile_picture = models.ImageField(
        upload_to='profile_pictures/',
        blank=True,
        null=True,
    )
    bio = models.TextField(blank=True, default='')
    interests = models.JSONField(default=list, blank=True)
    daily_goal_topics = models.PositiveSmallIntegerField(
        default=1,
        validators=[MinValueValidator(1)],
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'User Profile'
        verbose_name_plural = 'User Profiles'
        constraints = [
            models.CheckConstraint(
                condition=models.Q(daily_goal_topics__gte=1),
                name='userprofile_daily_goal_topics_gte_1',
            ),
        ]

    def clean(self):
        super().clean()
        if not isinstance(self.interests, list) or not all(
            isinstance(item, str) and item.strip() for item in self.interests
        ):
            raise ValidationError(
                {'interests': 'Interests must be a list of non-empty strings.'}
            )
        self.interests = [item.strip() for item in self.interests]

    def __str__(self):
        return f"{self.user.username}'s Profile"
