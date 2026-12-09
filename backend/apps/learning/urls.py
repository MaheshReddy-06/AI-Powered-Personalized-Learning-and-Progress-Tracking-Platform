from django.urls import path

from .views import (
    LearningItemDetailView,
    LearningItemListCreateView,
    LearningItemTopicListCreateView,
    LearningItemTopicReorderView,
    TopicDetailView,
)

app_name = 'learning'

urlpatterns = [
    path(
        'learning/',
        LearningItemListCreateView.as_view(),
        name='learning-list-create',
    ),
    path(
        'learning/<int:pk>/',
        LearningItemDetailView.as_view(),
        name='learning-detail',
    ),
    path(
        'learning/<int:learning_id>/topics/',
        LearningItemTopicListCreateView.as_view(),
        name='learning-topic-list-create',
    ),
    path(
        'learning/<int:learning_id>/topics/reorder/',
        LearningItemTopicReorderView.as_view(),
        name='learning-topic-reorder',
    ),
    path(
        'topics/<int:pk>/',
        TopicDetailView.as_view(),
        name='topic-detail',
    ),
]
