from datetime import date, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from apps.learning.models import LearningCategory, LearningItem, Topic

from .models import TopicCompletion

User = get_user_model()


class TopicCompletionModelTests(TestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(
            username='alice',
            password='strong-password-123',
        )
        self.user2 = User.objects.create_user(
            username='bob',
            password='strong-password-123',
        )
        self.item = LearningItem.objects.create(
            owner=self.user1,
            title='Drawing',
            category=LearningCategory.ART,
        )
        self.topic = Topic.objects.create(
            learning_item=self.item,
            title='Perspective Basics',
        )

    def test_duplicate_completion_same_user_topic_date_prevented(self):
        today = date(2026, 12, 6)
        yesterday = date(2026, 12, 5)

        TopicCompletion.objects.create(
            user=self.user1,
            topic=self.topic,
            completed_date=today,
        )
        # Same topic on a different date is allowed (preserves historical records)
        TopicCompletion.objects.create(
            user=self.user1,
            topic=self.topic,
            completed_date=yesterday,
        )
        self.assertEqual(TopicCompletion.objects.filter(user=self.user1).count(), 2)

        # Duplicate on the same date raises IntegrityError
        with self.assertRaises(IntegrityError):
            TopicCompletion.objects.create(
                user=self.user1,
                topic=self.topic,
                completed_date=today,
            )

    def test_cannot_complete_another_users_topic(self):
        completion = TopicCompletion(
            user=self.user2,
            topic=self.topic,
            completed_date=date(2026, 12, 6),
        )
        with self.assertRaises(ValidationError):
            completion.full_clean()


class ProgressAndCalendarAPITests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username='alice',
            email='alice@example.com',
            password='StrongPassword123!',
        )
        self.bob = User.objects.create_user(
            username='bob',
            email='bob@example.com',
            password='StrongPassword123!',
        )
        self.alice_token = str(RefreshToken.for_user(self.alice).access_token)
        self.bob_token = str(RefreshToken.for_user(self.bob).access_token)

        self.python_item = LearningItem.objects.create(
            owner=self.alice,
            title='Python',
            category=LearningCategory.TECHNOLOGY,
        )
        self.guitar_item = LearningItem.objects.create(
            owner=self.alice,
            title='Guitar',
            category=LearningCategory.MUSIC,
        )
        self.py_topic_1 = Topic.objects.create(
            learning_item=self.python_item,
            title='Functions',
            order=1,
        )
        self.py_topic_2 = Topic.objects.create(
            learning_item=self.python_item,
            title='Decorators',
            order=2,
        )
        self.guitar_topic = Topic.objects.create(
            learning_item=self.guitar_item,
            title='Open Chords',
            order=1,
        )

        self.bob_item = LearningItem.objects.create(
            owner=self.bob,
            title='French',
            category=LearningCategory.LANGUAGES,
        )
        self.bob_topic = Topic.objects.create(
            learning_item=self.bob_item,
            title='Greetings',
            order=1,
        )

        self.completions_url = reverse('progress:completion-list-create')
        self.calendar_url = reverse('progress:calendar')
        self.dashboard_url = reverse('progress:dashboard')

    def _auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

    # ------------------------------------------------------------------
    # Authentication
    # ------------------------------------------------------------------
    def test_unauthenticated_requests_return_401(self):
        completion = TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=date(2026, 12, 1),
        )
        detail_url = reverse('progress:completion-detail', args=[completion.pk])

        endpoints = [
            ('get', self.completions_url),
            ('post', self.completions_url),
            ('get', detail_url),
            ('patch', detail_url),
            ('delete', detail_url),
            ('get', self.calendar_url),
            ('get', self.dashboard_url),
        ]
        for method, url in endpoints:
            res = getattr(self.client, method)(url, {}, format='json')
            self.assertEqual(
                res.status_code,
                status.HTTP_401_UNAUTHORIZED,
                f'{method.upper()} {url} should require auth',
            )

    # ------------------------------------------------------------------
    # Completion CRUD, default date, duplicates, and IntegrityError
    # ------------------------------------------------------------------
    def test_create_completion_defaults_to_localdate_and_explicit_date(self):
        self._auth(self.alice_token)
        local_today = timezone.localdate()

        # Default date (Asia/Kolkata localdate)
        default_res = self.client.post(
            self.completions_url,
            {
                'topic': self.py_topic_1.pk,
                'notes': 'Practiced closures',
                'user': self.bob.pk,  # ignored
            },
            format='json',
        )
        self.assertEqual(default_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(default_res.data['completed_date'], local_today.isoformat())
        self.assertEqual(default_res.data['topic_title'], 'Functions')
        self.assertEqual(default_res.data['learning_item_title'], 'Python')
        self.assertEqual(default_res.data['category'], LearningCategory.TECHNOLOGY)
        created = TopicCompletion.objects.get(pk=default_res.data['id'])
        self.assertEqual(created.user, self.alice)

        # Explicit past date
        past_date = local_today - timedelta(days=3)
        explicit_res = self.client.post(
            self.completions_url,
            {
                'topic': self.py_topic_1.pk,
                'completed_date': past_date.isoformat(),
            },
            format='json',
        )
        self.assertEqual(explicit_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(explicit_res.data['completed_date'], past_date.isoformat())

    def test_duplicate_completion_rejected_and_integrity_error_returns_400(self):
        self._auth(self.alice_token)
        target_date = date(2026, 12, 5)

        first_res = self.client.post(
            self.completions_url,
            {
                'topic': self.py_topic_1.pk,
                'completed_date': target_date.isoformat(),
            },
            format='json',
        )
        self.assertEqual(first_res.status_code, status.HTTP_201_CREATED)

        dup_res = self.client.post(
            self.completions_url,
            {
                'topic': self.py_topic_1.pk,
                'completed_date': target_date.isoformat(),
            },
            format='json',
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Concurrent IntegrityError fallback returns 400, not 500
        with patch(
            'rest_framework.serializers.ModelSerializer.create',
            side_effect=IntegrityError('duplicate key value violates unique constraint'),
        ):
            race_res = self.client.post(
                self.completions_url,
                {
                    'topic': self.py_topic_2.pk,
                    'completed_date': target_date.isoformat(),
                },
                format='json',
            )
        self.assertEqual(race_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_notes_and_prevent_changing_topic_date_or_user(self):
        self._auth(self.alice_token)
        original_date = date(2026, 12, 4)
        completion = TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=original_date,
            notes='Initial note',
        )
        detail_url = reverse('progress:completion-detail', args=[completion.pk])

        patch_res = self.client.patch(
            detail_url,
            {
                'notes': 'Updated study note',
                'topic': self.py_topic_2.pk,
                'completed_date': '2026-12-01',
                'user': self.bob.pk,
            },
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['notes'], 'Updated study note')
        self.assertEqual(patch_res.data['topic'], self.py_topic_1.pk)
        self.assertEqual(patch_res.data['completed_date'], original_date.isoformat())

        completion.refresh_from_db()
        self.assertEqual(completion.user, self.alice)
        self.assertEqual(completion.topic, self.py_topic_1)
        self.assertEqual(completion.completed_date, original_date)

    def test_delete_completion_preserves_other_dates(self):
        self._auth(self.alice_token)
        c1 = TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=date(2026, 12, 1),
        )
        c2 = TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=date(2026, 12, 2),
        )

        del_res = self.client.delete(
            reverse('progress:completion-detail', args=[c1.pk])
        )
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(TopicCompletion.objects.filter(pk=c1.pk).exists())
        self.assertTrue(TopicCompletion.objects.filter(pk=c2.pk).exists())

    # ------------------------------------------------------------------
    # Filtering and invalid date/range handling
    # ------------------------------------------------------------------
    def test_completion_filters_and_invalid_filter_validation(self):
        self._auth(self.alice_token)
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=date(2026, 12, 1),
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_2,
            completed_date=date(2026, 12, 5),
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.guitar_topic,
            completed_date=date(2026, 12, 10),
        )
        # Bob's completion must never appear
        TopicCompletion.objects.create(
            user=self.bob,
            topic=self.bob_topic,
            completed_date=date(2026, 12, 5),
        )

        # Date range
        range_res = self.client.get(
            f'{self.completions_url}?start_date=2026-12-01&end_date=2026-12-06'
        )
        self.assertEqual(range_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(range_res.data), 2)

        # Exact date
        date_res = self.client.get(f'{self.completions_url}?date=2026-12-10')
        self.assertEqual(date_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(date_res.data), 1)
        self.assertEqual(date_res.data[0]['topic'], self.guitar_topic.pk)

        # Topic filter
        topic_res = self.client.get(
            f'{self.completions_url}?topic={self.py_topic_2.pk}'
        )
        self.assertEqual(topic_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(topic_res.data), 1)

        # Learning item filter combined with start_date
        combined_res = self.client.get(
            f'{self.completions_url}?learning_item={self.python_item.pk}&start_date=2026-12-02'
        )
        self.assertEqual(combined_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(combined_res.data), 1)
        self.assertEqual(combined_res.data[0]['topic'], self.py_topic_2.pk)

        # Invalid date format
        bad_date = self.client.get(f'{self.completions_url}?start_date=12-01-2026')
        self.assertEqual(bad_date.status_code, status.HTTP_400_BAD_REQUEST)

        # start_date after end_date
        bad_range = self.client.get(
            f'{self.completions_url}?start_date=2026-12-10&end_date=2026-12-01'
        )
        self.assertEqual(bad_range.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid topic id
        bad_topic = self.client.get(f'{self.completions_url}?topic=abc')
        self.assertEqual(bad_topic.status_code, status.HTTP_400_BAD_REQUEST)

    # ------------------------------------------------------------------
    # Monthly Calendar API
    # ------------------------------------------------------------------
    def test_monthly_calendar_aggregation_and_validation(self):
        self._auth(self.alice_token)
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=date(2026, 12, 1),
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.guitar_topic,
            completed_date=date(2026, 12, 1),
        )
        TopicCompletion.objects.create(
            user=self.bob,
            topic=self.bob_topic,
            completed_date=date(2026, 12, 1),
        )

        res = self.client.get(f'{self.calendar_url}?year=2026&month=12')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['year'], 2026)
        self.assertEqual(res.data['month'], 12)
        self.assertEqual(len(res.data['days']), 31)

        day_1 = res.data['days'][0]
        self.assertEqual(day_1['date'], '2026-12-01')
        self.assertEqual(day_1['completion_count'], 2)
        self.assertEqual(len(day_1['completions']), 2)
        self.assertEqual(day_1['completions'][0]['learning_item_title'], 'Python')
        self.assertEqual(day_1['completions'][0]['category'], LearningCategory.TECHNOLOGY)

        day_2 = res.data['days'][1]
        self.assertEqual(day_2['date'], '2026-12-02')
        self.assertEqual(day_2['completion_count'], 0)
        self.assertEqual(day_2['completions'], [])

        # Default calendar uses current Asia/Kolkata year/month
        today = timezone.localdate()
        default_res = self.client.get(self.calendar_url)
        self.assertEqual(default_res.status_code, status.HTTP_200_OK)
        self.assertEqual(default_res.data['year'], today.year)
        self.assertEqual(default_res.data['month'], today.month)

        # Invalid month / year
        self.assertEqual(
            self.client.get(f'{self.calendar_url}?month=13').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(f'{self.calendar_url}?month=abc').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(f'{self.calendar_url}?year=1800').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    # ------------------------------------------------------------------
    # Dashboard Statistics & Streak Calculations
    # ------------------------------------------------------------------
    def test_dashboard_stats_accuracy_and_daily_goal_capping(self):
        self._auth(self.alice_token)
        self.alice.profile.daily_goal_topics = 2
        self.alice.profile.save()

        today = timezone.localdate()
        yesterday = today - timedelta(days=1)

        # py_topic_1 completed on 2 dates -> counts as 1 unique completed topic, 2 total completions
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=today,
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=yesterday,
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_2,
            completed_date=today,
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.guitar_topic,
            completed_date=today,
        )
        # Bob's completion must not affect Alice's dashboard
        TopicCompletion.objects.create(
            user=self.bob,
            topic=self.bob_topic,
            completed_date=today,
        )

        res = self.client.get(self.dashboard_url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['total_learning_titles'], 2)
        self.assertEqual(res.data['total_topics'], 3)
        self.assertEqual(res.data['unique_completed_topics'], 3)
        self.assertEqual(res.data['total_completions'], 4)
        self.assertEqual(res.data['today_completions'], 3)
        self.assertEqual(res.data['daily_goal_topics'], 2)
        self.assertEqual(res.data['daily_goal_progress']['completed'], 3)
        self.assertEqual(res.data['daily_goal_progress']['goal'], 2)
        self.assertEqual(res.data['daily_goal_progress']['percentage'], 100.0)
        self.assertEqual(res.data['current_streak'], 2)
        self.assertEqual(len(res.data['daily_activity']), 30)
        self.assertEqual(res.data['daily_activity'][-1]['date'], today.isoformat())
        self.assertEqual(res.data['daily_activity'][-1]['completion_count'], 3)
        self.assertEqual(res.data['daily_activity'][0]['completion_count'], 0)

        progress_by_title = {
            item['title']: item for item in res.data['learning_progress']
        }
        self.assertEqual(progress_by_title['Python']['total_topics'], 2)
        self.assertEqual(progress_by_title['Python']['completed_topics'], 2)
        self.assertEqual(progress_by_title['Python']['completion_percentage'], 100.0)
        self.assertEqual(progress_by_title['Guitar']['total_topics'], 1)
        self.assertEqual(progress_by_title['Guitar']['completed_topics'], 1)
        self.assertEqual(progress_by_title['Guitar']['completion_percentage'], 100.0)

    def test_streak_continues_from_yesterday_and_resets_when_gap(self):
        self._auth(self.alice_token)
        today = timezone.localdate()
        yesterday = today - timedelta(days=1)
        two_days_ago = today - timedelta(days=2)

        # Streak continuing from yesterday (no completion today)
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=yesterday,
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_2,
            completed_date=two_days_ago,
        )
        res = self.client.get(self.dashboard_url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['current_streak'], 2)

        # Remove yesterday's completion -> gap of 2 days -> streak is 0
        TopicCompletion.objects.filter(
            user=self.alice,
            completed_date=yesterday,
        ).delete()
        res_gap = self.client.get(self.dashboard_url)
        self.assertEqual(res_gap.status_code, status.HTTP_200_OK)
        self.assertEqual(res_gap.data['current_streak'], 0)

    # ------------------------------------------------------------------
    # Cross-user isolation
    # ------------------------------------------------------------------
    def test_cross_user_isolation_across_all_endpoints(self):
        alice_completion = TopicCompletion.objects.create(
            user=self.alice,
            topic=self.py_topic_1,
            completed_date=date(2026, 12, 1),
        )

        self._auth(self.bob_token)

        # Cannot create completion for Alice's topic
        create_res = self.client.post(
            self.completions_url,
            {'topic': self.py_topic_1.pk},
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('topic', create_res.data)

        # Cannot retrieve, patch, or delete Alice's completion
        detail_url = reverse('progress:completion-detail', args=[alice_completion.pk])
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(detail_url, {'notes': 'Hacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(detail_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )
