from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import LearningCategory, LearningItem, Topic
from .serializers import (
    LearningItemSerializer,
    TopicReorderSerializer,
    TopicSerializer,
)


class LearningItemListCreateView(generics.ListCreateAPIView):
    """List the authenticated user's learning titles or create a new one."""

    permission_classes = [IsAuthenticated]
    serializer_class = LearningItemSerializer

    def get_queryset(self):
        queryset = LearningItem.objects.filter(
            owner=self.request.user
        ).prefetch_related('topics')

        category = self.request.query_params.get('category')
        if category is not None:
            cleaned_category = category.strip()
            if cleaned_category:
                if cleaned_category not in LearningCategory.values:
                    valid = ', '.join(LearningCategory.values)
                    raise ValidationError(
                        {
                            'category': (
                                f"Invalid category '{cleaned_category}'. "
                                f'Valid choices are: {valid}.'
                            )
                        }
                    )
                queryset = queryset.filter(category=cleaned_category)

        search = self.request.query_params.get('search')
        if search and search.strip():
            queryset = queryset.filter(title__icontains=search.strip())

        return queryset

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class LearningItemDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, update, or delete a single learning title owned by the user."""

    permission_classes = [IsAuthenticated]
    serializer_class = LearningItemSerializer

    def get_queryset(self):
        return LearningItem.objects.filter(
            owner=self.request.user
        ).prefetch_related('topics')


class LearningItemTopicListCreateView(generics.ListCreateAPIView):
    """List or create topics under a learning title owned by the user."""

    permission_classes = [IsAuthenticated]
    serializer_class = TopicSerializer

    def _get_learning_item(self, lock=False):
        queryset = LearningItem.objects.all()
        if lock:
            queryset = queryset.select_for_update()
        return get_object_or_404(
            queryset,
            pk=self.kwargs['learning_id'],
            owner=self.request.user,
        )

    def get_queryset(self):
        learning_item = self._get_learning_item()
        return Topic.objects.filter(learning_item=learning_item)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        learning_item = self._get_learning_item(lock=True)
        serializer.save(learning_item=learning_item)


class LearningItemTopicReorderView(APIView):
    """Atomically reorder all topics belonging to a user's learning title."""

    permission_classes = [IsAuthenticated]

    def post(self, request, learning_id):
        with transaction.atomic():
            learning_item = get_object_or_404(
                LearningItem.objects.select_for_update(),
                pk=learning_id,
                owner=request.user,
            )
            topics_by_id = {
                topic.pk: topic
                for topic in Topic.objects.select_for_update().filter(
                    learning_item=learning_item
                )
            }
            serializer = TopicReorderSerializer(
                data=request.data,
                context={
                    'learning_item': learning_item,
                    'existing_ids': set(topics_by_id.keys()),
                },
            )
            serializer.is_valid(raise_exception=True)
            topic_ids = serializer.validated_data['topic_ids']

            ordered_topics = []
            for index, topic_id in enumerate(topic_ids, start=1):
                topic = topics_by_id[topic_id]
                topic.order = index
                ordered_topics.append(topic)

            if ordered_topics:
                Topic.objects.bulk_update(ordered_topics, ['order'])

        updated_topics = learning_item.topics.all()
        return Response(
            TopicSerializer(updated_topics, many=True).data,
            status=status.HTTP_200_OK,
        )


class TopicDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, update, or delete an individual topic owned by the user."""

    permission_classes = [IsAuthenticated]
    serializer_class = TopicSerializer

    def get_queryset(self):
        return Topic.objects.filter(learning_item__owner=self.request.user)
