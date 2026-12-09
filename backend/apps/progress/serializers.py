from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from .models import TopicCompletion


class TopicCompletionSerializer(serializers.ModelSerializer):
    topic_title = serializers.CharField(source='topic.title', read_only=True)
    learning_item = serializers.IntegerField(
        source='topic.learning_item_id',
        read_only=True,
    )
    learning_item_title = serializers.CharField(
        source='topic.learning_item.title',
        read_only=True,
    )
    category = serializers.CharField(
        source='topic.learning_item.category',
        read_only=True,
    )
    completed_date = serializers.DateField(
        required=False,
        default=timezone.localdate,
    )

    class Meta:
        model = TopicCompletion
        fields = (
            'id',
            'topic',
            'topic_title',
            'learning_item',
            'learning_item_title',
            'category',
            'completed_date',
            'notes',
            'created_at',
        )
        read_only_fields = (
            'id',
            'topic_title',
            'learning_item',
            'learning_item_title',
            'category',
            'created_at',
        )

    def validate_topic(self, value):
        request = self.context.get('request')
        if (
            request
            and request.user
            and request.user.is_authenticated
            and value.learning_item.owner_id != request.user.id
        ):
            raise serializers.ValidationError(
                'You can only record completions for your own learning topics.'
            )
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        if (
            self.instance is None
            and request
            and request.user
            and request.user.is_authenticated
        ):
            topic = attrs['topic']
            completed_date = attrs.get('completed_date') or timezone.localdate()
            attrs['completed_date'] = completed_date
            if TopicCompletion.objects.filter(
                user=request.user,
                topic=topic,
                completed_date=completed_date,
            ).exists():
                raise serializers.ValidationError(
                    'You have already marked this topic as completed for this date.'
                )
        return attrs

    def create(self, validated_data):
        try:
            with transaction.atomic():
                return super().create(validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                'You have already marked this topic as completed for this date.'
            ) from exc


class TopicCompletionUpdateSerializer(serializers.ModelSerializer):
    topic_title = serializers.CharField(source='topic.title', read_only=True)
    learning_item = serializers.IntegerField(
        source='topic.learning_item_id',
        read_only=True,
    )
    learning_item_title = serializers.CharField(
        source='topic.learning_item.title',
        read_only=True,
    )
    category = serializers.CharField(
        source='topic.learning_item.category',
        read_only=True,
    )

    class Meta:
        model = TopicCompletion
        fields = (
            'id',
            'topic',
            'topic_title',
            'learning_item',
            'learning_item_title',
            'category',
            'completed_date',
            'notes',
            'created_at',
        )
        read_only_fields = (
            'id',
            'topic',
            'topic_title',
            'learning_item',
            'learning_item_title',
            'category',
            'completed_date',
            'created_at',
        )
