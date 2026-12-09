import calendar
from collections import defaultdict
from datetime import date, timedelta

from django.db.models import Count, Q
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.learning.models import LearningItem
from apps.users.models import UserProfile

from .models import TopicCompletion
from .serializers import (
    TopicCompletionSerializer,
    TopicCompletionUpdateSerializer,
)


def _parse_query_date(value, field_name):
    parsed = parse_date(value.strip())
    if parsed is None:
        raise ValidationError(
            {field_name: f"Invalid date format for '{field_name}'. Use YYYY-MM-DD."}
        )
    return parsed


def _parse_positive_int(value, field_name):
    try:
        parsed = int(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError(
            {field_name: f"'{field_name}' must be a positive integer."}
        ) from exc
    if parsed < 1:
        raise ValidationError(
            {field_name: f"'{field_name}' must be a positive integer."}
        )
    return parsed


class TopicCompletionListCreateView(generics.ListCreateAPIView):
    """List filtered completion history or mark a topic completed for a date."""

    permission_classes = [IsAuthenticated]
    serializer_class = TopicCompletionSerializer

    def get_queryset(self):
        queryset = TopicCompletion.objects.filter(
            user=self.request.user
        ).select_related('topic', 'topic__learning_item')

        params = self.request.query_params

        date_param = params.get('date')
        if date_param is not None and date_param.strip():
            queryset = queryset.filter(
                completed_date=_parse_query_date(date_param, 'date')
            )

        start_param = params.get('start_date')
        end_param = params.get('end_date')
        start_date = (
            _parse_query_date(start_param, 'start_date')
            if start_param is not None and start_param.strip()
            else None
        )
        end_date = (
            _parse_query_date(end_param, 'end_date')
            if end_param is not None and end_param.strip()
            else None
        )

        if start_date and end_date and start_date > end_date:
            raise ValidationError(
                {'date_range': 'start_date cannot be after end_date.'}
            )

        if start_date:
            queryset = queryset.filter(completed_date__gte=start_date)
        if end_date:
            queryset = queryset.filter(completed_date__lte=end_date)

        topic_param = params.get('topic')
        if topic_param is not None and topic_param.strip():
            queryset = queryset.filter(
                topic_id=_parse_positive_int(topic_param, 'topic')
            )

        learning_item_param = params.get('learning_item')
        if learning_item_param is not None and learning_item_param.strip():
            queryset = queryset.filter(
                topic__learning_item_id=_parse_positive_int(
                    learning_item_param,
                    'learning_item',
                )
            )

        return queryset

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class TopicCompletionDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, update notes on, or delete one completion record owned by the user."""

    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        return TopicCompletion.objects.filter(
            user=self.request.user
        ).select_related('topic', 'topic__learning_item')

    def get_serializer_class(self):
        if self.request.method == 'PATCH':
            return TopicCompletionUpdateSerializer
        return TopicCompletionSerializer


class MonthlyCalendarView(APIView):
    """Return day-by-day completion activity for a selected month."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()

        year_param = request.query_params.get('year')
        month_param = request.query_params.get('month')

        if year_param is not None and year_param.strip():
            try:
                year = int(year_param)
            except ValueError as exc:
                raise ValidationError({'year': 'Year must be a valid integer.'}) from exc
            if year < 1900 or year > 2100:
                raise ValidationError(
                    {'year': 'Year must be between 1900 and 2100.'}
                )
        else:
            year = today.year

        if month_param is not None and month_param.strip():
            try:
                month = int(month_param)
            except ValueError as exc:
                raise ValidationError(
                    {'month': 'Month must be a valid integer.'}
                ) from exc
            if month < 1 or month > 12:
                raise ValidationError({'month': 'Month must be between 1 and 12.'})
        else:
            month = today.month

        _, num_days = calendar.monthrange(year, month)
        first_day = date(year, month, 1)
        last_day = date(year, month, num_days)

        completions = (
            TopicCompletion.objects.filter(
                user=request.user,
                completed_date__range=(first_day, last_day),
            )
            .select_related('topic', 'topic__learning_item')
            .order_by('completed_date', 'created_at', 'id')
        )

        grouped = defaultdict(list)
        for completion in completions:
            grouped[completion.completed_date].append(
                {
                    'id': completion.id,
                    'topic_id': completion.topic_id,
                    'topic_title': completion.topic.title,
                    'learning_item_id': completion.topic.learning_item_id,
                    'learning_item_title': completion.topic.learning_item.title,
                    'category': completion.topic.learning_item.category,
                }
            )

        days = []
        for day_num in range(1, num_days + 1):
            current_day = date(year, month, day_num)
            day_completions = grouped.get(current_day, [])
            days.append(
                {
                    'date': current_day.isoformat(),
                    'completion_count': len(day_completions),
                    'completions': day_completions,
                }
            )

        return Response(
            {
                'year': year,
                'month': month,
                'days': days,
            },
            status=status.HTTP_200_OK,
        )


class DashboardStatsView(APIView):
    """Return real database-backed learning and progress statistics."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        yesterday = today - timedelta(days=1)
        activity_start = today - timedelta(days=29)

        daily_goal = (
            UserProfile.objects.filter(user=request.user)
            .values_list('daily_goal_topics', flat=True)
            .first()
        )
        if not daily_goal:
            daily_goal = 1

        learning_items = list(
            LearningItem.objects.filter(owner=request.user)
            .annotate(
                total_topics=Count('topics', distinct=True),
                completed_topics=Count(
                    'topics',
                    filter=Q(topics__completions__user=request.user),
                    distinct=True,
                ),
            )
            .order_by('-created_at')
        )

        total_learning_titles = len(learning_items)
        total_topics = sum(item.total_topics for item in learning_items)
        unique_completed_topics = sum(
            item.completed_topics for item in learning_items
        )

        learning_progress = [
            {
                'id': item.id,
                'title': item.title,
                'category': item.category,
                'total_topics': item.total_topics,
                'completed_topics': item.completed_topics,
                'completion_percentage': (
                    round((item.completed_topics / item.total_topics) * 100, 1)
                    if item.total_topics > 0
                    else 0.0
                ),
            }
            for item in learning_items
        ]

        completion_totals = TopicCompletion.objects.filter(
            user=request.user
        ).aggregate(
            total_completions=Count('id'),
            today_completions=Count('id', filter=Q(completed_date=today)),
        )
        total_completions = completion_totals['total_completions'] or 0
        today_completions = completion_totals['today_completions'] or 0

        daily_goal_percentage = round(
            min((today_completions / daily_goal) * 100, 100.0),
            1,
        )

        daily_counts_qs = (
            TopicCompletion.objects.filter(
                user=request.user,
                completed_date__range=(activity_start, today),
            )
            .values('completed_date')
            .annotate(count=Count('id'))
        )
        daily_counts_map = {
            row['completed_date']: row['count'] for row in daily_counts_qs
        }
        daily_activity = [
            {
                'date': (activity_start + timedelta(days=offset)).isoformat(),
                'completion_count': daily_counts_map.get(
                    activity_start + timedelta(days=offset),
                    0,
                ),
            }
            for offset in range(30)
        ]

        active_dates = list(
            TopicCompletion.objects.filter(
                user=request.user,
                completed_date__lte=today,
            )
            .values_list('completed_date', flat=True)
            .distinct()
            .order_by('-completed_date')
        )
        current_streak = 0
        if active_dates:
            if active_dates[0] == today:
                expected_date = today
            elif active_dates[0] == yesterday:
                expected_date = yesterday
            else:
                expected_date = None

            if expected_date is not None:
                for active_date in active_dates:
                    if active_date == expected_date:
                        current_streak += 1
                        expected_date -= timedelta(days=1)
                    else:
                        break

        return Response(
            {
                'total_learning_titles': total_learning_titles,
                'total_topics': total_topics,
                'unique_completed_topics': unique_completed_topics,
                'total_completions': total_completions,
                'today_completions': today_completions,
                'daily_goal_topics': daily_goal,
                'daily_goal_progress': {
                    'completed': today_completions,
                    'goal': daily_goal,
                    'percentage': daily_goal_percentage,
                },
                'current_streak': current_streak,
                'daily_activity': daily_activity,
                'learning_progress': learning_progress,
            },
            status=status.HTTP_200_OK,
        )
