import warnings
from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .models import UserProfile

User = get_user_model()

MAX_PROFILE_PICTURE_BYTES = 5 * 1024 * 1024
EXTENSION_TO_PIL_FORMAT = {
    '.jpg': 'JPEG',
    '.jpeg': 'JPEG',
    '.png': 'PNG',
    '.webp': 'WEBP',
    '.gif': 'GIF',
}
ALLOWED_IMAGE_EXTENSIONS = set(EXTENSION_TO_PIL_FORMAT.keys())


class UserSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'date_joined')
        read_only_fields = ('id', 'username', 'date_joined')


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, style={'input_type': 'password'})
    password_confirm = serializers.CharField(
        write_only=True,
        style={'input_type': 'password'},
    )
    first_name = serializers.CharField(max_length=150, required=False, default='')
    last_name = serializers.CharField(max_length=150, required=False, default='')

    def validate_username(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Username is required.')
        if User.objects.filter(username__iexact=cleaned).exists():
            raise serializers.ValidationError('A user with that username already exists.')
        return cleaned

    def validate_email(self, value):
        cleaned = value.strip().lower()
        if User.objects.filter(email__iexact=cleaned).exists():
            raise serializers.ValidationError('A user with that email already exists.')
        return cleaned

    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError(
                {'password_confirm': 'Passwords do not match.'}
            )

        candidate_user = User(
            username=attrs['username'],
            email=attrs['email'],
            first_name=attrs.get('first_name', '').strip(),
            last_name=attrs.get('last_name', '').strip(),
        )
        validate_password(attrs['password'], user=candidate_user)
        return attrs

    def create(self, validated_data):
        validated_data.pop('password_confirm')
        password = validated_data.pop('password')
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=password,
            first_name=validated_data.get('first_name', '').strip(),
            last_name=validated_data.get('last_name', '').strip(),
        )
        UserProfile.objects.get_or_create(user=user)
        return user


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField(write_only=True)

    def validate(self, attrs):
        try:
            self._token = RefreshToken(attrs['refresh'])
        except TokenError as exc:
            raise serializers.ValidationError(
                {'refresh': 'Invalid or expired refresh token.'}
            ) from exc

        request = self.context.get('request')
        token_user_id = self._token.get('user_id')
        if (
            request is None
            or not request.user
            or not request.user.is_authenticated
            or token_user_id is None
            or str(token_user_id) != str(request.user.pk)
        ):
            raise serializers.ValidationError(
                {'refresh': 'This refresh token does not belong to the authenticated user.'}
            )

        return attrs

    def save(self, **kwargs):
        try:
            self._token.blacklist()
        except TokenError as exc:
            raise serializers.ValidationError(
                {'refresh': 'Token has already been blacklisted or is invalid.'}
            ) from exc


class UserProfileSerializer(serializers.ModelSerializer):
    user = UserSummarySerializer(read_only=True)
    first_name = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=True,
        write_only=True,
    )
    last_name = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=True,
        write_only=True,
    )
    email = serializers.EmailField(required=False, write_only=True)

    class Meta:
        model = UserProfile
        fields = (
            'id',
            'user',
            'display_name',
            'profile_picture',
            'bio',
            'interests',
            'daily_goal_topics',
            'first_name',
            'last_name',
            'email',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'user', 'created_at', 'updated_at')

    def validate_email(self, value):
        cleaned = value.strip().lower()
        user_id = self.instance.user_id if self.instance else None
        if User.objects.filter(email__iexact=cleaned).exclude(pk=user_id).exists():
            raise serializers.ValidationError('A user with that email already exists.')
        return cleaned

    def validate_interests(self, value):
        if not isinstance(value, list) or not all(
            isinstance(item, str) and item.strip() for item in value
        ):
            raise serializers.ValidationError(
                'Interests must be a list of non-empty strings.'
            )
        return [item.strip() for item in value]

    def validate_profile_picture(self, value):
        if value is None:
            return value
        if value.size > MAX_PROFILE_PICTURE_BYTES:
            raise serializers.ValidationError(
                'Profile picture size cannot exceed 5 MB.'
            )
        ext = Path(value.name).suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise serializers.ValidationError(
                'Unsupported image format. Allowed formats: JPG, JPEG, PNG, WEBP, GIF.'
            )

        try:
            value.seek(0)
            with warnings.catch_warnings():
                warnings.simplefilter('error', Image.DecompressionBombWarning)
                with Image.open(value) as img:
                    detected_format = (img.format or '').upper()
                    img.verify()
        except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
            raise serializers.ValidationError(
                'Image dimensions exceed the maximum allowed limit.'
            ) from exc
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            raise serializers.ValidationError(
                'Uploaded file is not a valid image.'
            ) from exc
        finally:
            value.seek(0)

        expected_format = EXTENSION_TO_PIL_FORMAT[ext]
        if detected_format != expected_format:
            raise serializers.ValidationError(
                'Image content does not match the file extension.'
            )

        return value

    @transaction.atomic
    def update(self, instance, validated_data):
        user_fields = {}
        for field in ('first_name', 'last_name', 'email'):
            if field in validated_data:
                value = validated_data.pop(field)
                user_fields[field] = value.strip() if isinstance(value, str) else value

        if user_fields:
            for attr, val in user_fields.items():
                setattr(instance.user, attr, val)
            instance.user.save(update_fields=list(user_fields.keys()))

        return super().update(instance, validated_data)
