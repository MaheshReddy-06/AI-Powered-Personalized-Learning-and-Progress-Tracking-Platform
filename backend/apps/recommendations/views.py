from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.learning.models import LearningItem
from apps.learning.serializers import LearningItemSerializer

from .models import Recommendation, RecommendationStatus
from .serializers import (
    RecommendationGenerateSerializer,
    RecommendationSerializer,
)
from .services import generate_recommendations_for_user


class RecommendationListView(generics.ListAPIView):
    """Return pending recommendations for the authenticated user."""

    permission_classes = [IsAuthenticated]
    serializer_class = RecommendationSerializer

    def get_queryset(self):
        user = self.request.user
        if not Recommendation.objects.filter(user=user).exists():
            generate_recommendations_for_user(user, limit=5)

        return Recommendation.objects.filter(
            user=user,
            status=RecommendationStatus.PENDING,
        )


class RecommendationGenerateView(APIView):
    """Generate additional eligible recommendations for the authenticated user."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = RecommendationGenerateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        limit = serializer.validated_data['limit']

        created = generate_recommendations_for_user(request.user, limit=limit)
        return Response(
            {
                'generated_count': len(created),
                'recommendations': RecommendationSerializer(created, many=True).data,
                'message': (
                    f'Generated {len(created)} new recommendation(s).'
                    if created
                    else 'No new eligible recommendations are available right now.'
                ),
            },
            status=status.HTTP_200_OK,
        )


class RecommendationDetailView(generics.RetrieveAPIView):
    """Retrieve a single recommendation belonging to the authenticated user."""

    permission_classes = [IsAuthenticated]
    serializer_class = RecommendationSerializer

    def get_queryset(self):
        return Recommendation.objects.filter(user=self.request.user)


class RecommendationAcceptView(APIView):
    """Accept a pending recommendation and create a LearningItem atomically."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        with transaction.atomic():
            recommendation = get_object_or_404(
                Recommendation.objects.select_for_update(),
                pk=pk,
                user=request.user,
            )

            if recommendation.status != RecommendationStatus.PENDING:
                raise ValidationError(
                    {
                        'status': (
                            f'Cannot accept a recommendation that is already '
                            f'{recommendation.status}.'
                        )
                    }
                )

            if LearningItem.objects.filter(
                owner=request.user,
                title__iexact=recommendation.recommended_title,
            ).exists():
                raise ValidationError(
                    {
                        'recommended_title': (
                            'You already have a learning title with this name.'
                        )
                    }
                )

            try:
                with transaction.atomic():
                    learning_item = LearningItem.objects.create(
                        owner=request.user,
                        title=recommendation.recommended_title,
                        category=recommendation.category,
                        description=recommendation.explanation,
                    )
            except IntegrityError as exc:
                raise ValidationError(
                    {
                        'recommended_title': (
                            'You already have a learning title with this name.'
                        )
                    }
                ) from exc

            recommendation.status = RecommendationStatus.ACCEPTED
            recommendation.save(update_fields=['status', 'updated_at'])

        return Response(
            {
                'recommendation': RecommendationSerializer(recommendation).data,
                'learning_item': LearningItemSerializer(learning_item).data,
            },
            status=status.HTTP_200_OK,
        )


class RecommendationDismissView(APIView):
    """Dismiss a pending recommendation belonging to the authenticated user."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        with transaction.atomic():
            recommendation = get_object_or_404(
                Recommendation.objects.select_for_update(),
                pk=pk,
                user=request.user,
            )

            if recommendation.status != RecommendationStatus.PENDING:
                raise ValidationError(
                    {
                        'status': (
                            f'Cannot dismiss a recommendation that is already '
                            f'{recommendation.status}.'
                        )
                    }
                )

            recommendation.status = RecommendationStatus.DISMISSED
            recommendation.save(update_fields=['status', 'updated_at'])

        return Response(
            RecommendationSerializer(recommendation).data,
            status=status.HTTP_200_OK,
        )
