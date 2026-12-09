from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import LearningItem, Topic


class TopicSerializer(serializers.ModelSerializer):
    class Meta:
        model = Topic
        fields = (
            'id',
            'learning_item',
            'title',
            'description',
            'order',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'learning_item', 'created_at', 'updated_at')

    def validate_title(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Topic title cannot be blank.')
        return cleaned


class LearningItemSerializer(serializers.ModelSerializer):
    topics = TopicSerializer(many=True, read_only=True)

    class Meta:
        model = LearningItem
        fields = (
            'id',
            'title',
            'category',
            'description',
            'topics',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'created_at', 'updated_at')

    def validate_title(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Learning title cannot be blank.')

        request = self.context.get('request')
        if request and request.user and request.user.is_authenticated:
            qs = LearningItem.objects.filter(
                owner=request.user,
                title__iexact=cleaned,
            )
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError(
                    'You already have a learning title with this name.'
                )

        return cleaned

    def create(self, validated_data):
        try:
            with transaction.atomic():
                return super().create(validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {'title': 'You already have a learning title with this name.'}
            ) from exc

    def update(self, instance, validated_data):
        try:
            with transaction.atomic():
                return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {'title': 'You already have a learning title with this name.'}
            ) from exc


class TopicReorderSerializer(serializers.Serializer):
    topic_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=True,
    )

    def validate_topic_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError('Duplicate topic IDs are not allowed.')

        learning_item = self.context['learning_item']
        existing_ids = self.context.get('existing_ids')
        if existing_ids is None:
            existing_ids = set(learning_item.topics.values_list('id', flat=True))

        if not set(value).issubset(existing_ids):
            raise serializers.ValidationError(
                'All topic IDs must belong to this learning title.'
            )

        if set(value) != existing_ids:
            raise serializers.ValidationError(
                'All topics for this learning title must be included in the reorder list.'
            )

        return value
