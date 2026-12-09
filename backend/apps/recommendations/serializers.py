from rest_framework import serializers

from .models import Recommendation


class RecommendationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Recommendation
        fields = (
            'id',
            'recommended_title',
            'category',
            'explanation',
            'relevance_score',
            'status',
            'created_at',
            'updated_at',
        )
        read_only_fields = (
            'id',
            'recommended_title',
            'category',
            'explanation',
            'relevance_score',
            'status',
            'created_at',
            'updated_at',
        )


class RecommendationGenerateSerializer(serializers.Serializer):
    limit = serializers.IntegerField(
        min_value=1,
        max_value=10,
        required=False,
        default=5,
    )
