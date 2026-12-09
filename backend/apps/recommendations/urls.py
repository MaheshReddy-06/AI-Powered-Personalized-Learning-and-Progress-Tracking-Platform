from django.urls import path

from .views import (
    RecommendationAcceptView,
    RecommendationDetailView,
    RecommendationDismissView,
    RecommendationGenerateView,
    RecommendationListView,
)

app_name = 'recommendations'

urlpatterns = [
    path(
        'recommendations/',
        RecommendationListView.as_view(),
        name='recommendation-list',
    ),
    path(
        'recommendations/generate/',
        RecommendationGenerateView.as_view(),
        name='recommendation-generate',
    ),
    path(
        'recommendations/<int:pk>/',
        RecommendationDetailView.as_view(),
        name='recommendation-detail',
    ),
    path(
        'recommendations/<int:pk>/accept/',
        RecommendationAcceptView.as_view(),
        name='recommendation-accept',
    ),
    path(
        'recommendations/<int:pk>/dismiss/',
        RecommendationDismissView.as_view(),
        name='recommendation-dismiss',
    ),
]
