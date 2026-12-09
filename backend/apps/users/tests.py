import shutil
import tempfile
import warnings
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.test import TestCase, override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from .models import UserProfile

User = get_user_model()


def create_test_image_file(name='avatar.png', fmt='PNG'):
    buffer = BytesIO()
    image = Image.new('RGB', (10, 10), color=(245, 185, 66))
    image.save(buffer, format=fmt)
    buffer.seek(0)
    return SimpleUploadedFile(
        name=name,
        content=buffer.read(),
        content_type=f'image/{fmt.lower()}',
    )


class UserProfileModelTests(TestCase):
    def test_profile_auto_created_for_new_user(self):
        user = User.objects.create_user(
            username='student1',
            email='student1@example.com',
            password='strong-password-123',
        )
        self.assertTrue(hasattr(user, 'profile'))
        self.assertEqual(str(user.profile), "student1's Profile")
        self.assertEqual(user.profile.interests, [])
        self.assertEqual(user.profile.daily_goal_topics, 1)

    def test_profile_interests_validation(self):
        user = User.objects.create_user(
            username='student2',
            password='strong-password-123',
        )
        user.profile.interests = ['Python', 123]
        with self.assertRaises(ValidationError):
            user.profile.full_clean()

        user.profile.interests = ['Python', '   ']
        with self.assertRaises(ValidationError):
            user.profile.full_clean()

        user.profile.interests = ['  Python ', 'Guitar']
        user.profile.full_clean()
        user.profile.save()
        user.profile.refresh_from_db()
        self.assertEqual(user.profile.interests, ['Python', 'Guitar'])

    def test_daily_goal_topics_minimum_enforced_at_db_and_model_level(self):
        user = User.objects.create_user(
            username='student3',
            password='strong-password-123',
        )
        user.profile.daily_goal_topics = 0
        with self.assertRaises(ValidationError):
            user.profile.full_clean()

        with self.assertRaises(IntegrityError):
            UserProfile.objects.filter(pk=user.profile.pk).update(
                daily_goal_topics=0
            )


class UserAuthAndProfileAPITests(APITestCase):
    def setUp(self):
        self.register_url = reverse('users:auth-register')
        self.login_url = reverse('users:auth-login')
        self.refresh_url = reverse('users:auth-token-refresh')
        self.logout_url = reverse('users:auth-logout')
        self.me_url = reverse('users:user-profile-me')
        self.temp_media = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.temp_media, ignore_errors=True)

    def _register_user(
        self,
        username='alice',
        email='alice@example.com',
        password='StrongPassword123!',
    ):
        return self.client.post(
            self.register_url,
            {
                'username': username,
                'email': email,
                'password': password,
                'password_confirm': password,
                'first_name': 'Alice',
                'last_name': 'Smith',
            },
            format='json',
        )

    def test_register_success(self):
        response = self._register_user()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn('user', response.data)
        self.assertIn('profile', response.data)
        self.assertIn('tokens', response.data)
        self.assertIn('access', response.data['tokens'])
        self.assertIn('refresh', response.data['tokens'])
        self.assertNotIn('password', response.data['user'])
        self.assertEqual(response.data['user']['username'], 'alice')
        self.assertTrue(User.objects.filter(username='alice').exists())
        user = User.objects.get(username='alice')
        self.assertTrue(UserProfile.objects.filter(user=user).exists())

    def test_register_duplicate_username_and_email_rejected(self):
        self._register_user(username='alice', email='alice@example.com')

        dup_username = self._register_user(
            username='Alice',
            email='other@example.com',
        )
        self.assertEqual(dup_username.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('username', dup_username.data)

        dup_email = self._register_user(
            username='alice2',
            email='ALICE@example.com',
        )
        self.assertEqual(dup_email.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', dup_email.data)

    def test_register_password_validation(self):
        mismatch = self.client.post(
            self.register_url,
            {
                'username': 'bob',
                'email': 'bob@example.com',
                'password': 'StrongPassword123!',
                'password_confirm': 'DifferentPassword123!',
            },
            format='json',
        )
        self.assertEqual(mismatch.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password_confirm', mismatch.data)

        weak = self._register_user(
            username='bob',
            email='bob@example.com',
            password='123',
        )
        self.assertEqual(weak.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_and_token_refresh(self):
        self._register_user()
        login_res = self.client.post(
            self.login_url,
            {'username': 'alice', 'password': 'StrongPassword123!'},
            format='json',
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertIn('access', login_res.data)
        self.assertIn('refresh', login_res.data)

        refresh_res = self.client.post(
            self.refresh_url,
            {'refresh': login_res.data['refresh']},
            format='json',
        )
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        self.assertIn('access', refresh_res.data)

    def test_logout_blacklists_refresh_token(self):
        reg_res = self._register_user()
        access = reg_res.data['tokens']['access']
        refresh = reg_res.data['tokens']['refresh']

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')
        logout_res = self.client.post(
            self.logout_url,
            {'refresh': refresh},
            format='json',
        )
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)
        self.assertNotIn('refresh', logout_res.data)
        self.assertNotIn('access', logout_res.data)

        # Blacklisted refresh token cannot be reused
        self.client.credentials()
        refresh_after = self.client.post(
            self.refresh_url,
            {'refresh': refresh},
            format='json',
        )
        self.assertEqual(refresh_after.status_code, status.HTTP_401_UNAUTHORIZED)

        # Invalid or already-blacklisted token on logout returns 400 safely
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')
        bad_logout = self.client.post(
            self.logout_url,
            {'refresh': 'not-a-valid-token'},
            format='json',
        )
        self.assertEqual(bad_logout.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unauthenticated_cannot_access_profile(self):
        get_res = self.client.get(self.me_url)
        patch_res = self.client.patch(
            self.me_url,
            {'display_name': 'Hacker'},
            format='json',
        )
        self.assertEqual(get_res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(patch_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_retrieve_and_update_own_profile(self):
        reg_res = self._register_user()
        access = reg_res.data['tokens']['access']
        original_id = reg_res.data['user']['id']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')

        get_res = self.client.get(self.me_url)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_res.data['user']['username'], 'alice')

        patch_res = self.client.patch(
            self.me_url,
            {
                'display_name': 'Alice S.',
                'bio': 'Learning Django and Guitar',
                'interests': ['Django', 'Guitar'],
                'first_name': 'Alicia',
                'last_name': 'Stone',
                'email': 'alicia@example.com',
                'username': 'hacked_username',
                'id': 9999,
            },
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['display_name'], 'Alice S.')
        self.assertEqual(patch_res.data['bio'], 'Learning Django and Guitar')
        self.assertEqual(patch_res.data['interests'], ['Django', 'Guitar'])
        self.assertEqual(patch_res.data['user']['first_name'], 'Alicia')
        self.assertEqual(patch_res.data['user']['last_name'], 'Stone')
        self.assertEqual(patch_res.data['user']['email'], 'alicia@example.com')
        # Immutable fields remain unchanged
        self.assertEqual(patch_res.data['user']['username'], 'alice')
        self.assertEqual(patch_res.data['user']['id'], original_id)

    def test_profile_picture_upload_and_validation(self):
        reg_res = self._register_user()
        access = reg_res.data['tokens']['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')

        with override_settings(MEDIA_ROOT=self.temp_media):
            img_file = create_test_image_file()
            res = self.client.patch(
                self.me_url,
                {'profile_picture': img_file},
                format='multipart',
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertIsNotNone(res.data['profile_picture'])

            bad_file = SimpleUploadedFile(
                'malware.txt',
                b'not an image',
                content_type='text/plain',
            )
            bad_res = self.client.patch(
                self.me_url,
                {'profile_picture': bad_file},
                format='multipart',
            )
            self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_user_cannot_access_or_modify_another_users_profile(self):
        alice_res = self._register_user(
            username='alice',
            email='alice@example.com',
        )
        bob_res = self._register_user(
            username='bob',
            email='bob@example.com',
        )
        bob_access = bob_res.data['tokens']['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {bob_access}')

        me_res = self.client.get(self.me_url)
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertEqual(me_res.data['user']['username'], 'bob')
        self.assertNotEqual(
            me_res.data['user']['id'],
            alice_res.data['user']['id'],
        )

        self.client.patch(
            self.me_url,
            {'bio': 'Bob bio only'},
            format='json',
        )
        alice_user = User.objects.get(username='alice')
        self.assertEqual(alice_user.profile.bio, '')

    def test_user_cannot_blacklist_another_users_refresh_token(self):
        alice_res = self._register_user(
            username='alice',
            email='alice@example.com',
        )
        bob_res = self._register_user(
            username='bob',
            email='bob@example.com',
        )
        alice_refresh = alice_res.data['tokens']['refresh']
        bob_access = bob_res.data['tokens']['access']

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {bob_access}')
        res = self.client.post(
            self.logout_url,
            {'refresh': alice_refresh},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('refresh', res.data)

        # Alice's refresh token must remain usable
        self.client.credentials()
        alice_refresh_res = self.client.post(
            self.refresh_url,
            {'refresh': alice_refresh},
            format='json',
        )
        self.assertEqual(alice_refresh_res.status_code, status.HTTP_200_OK)

    def test_refresh_token_rotation_invalidates_previous_token(self):
        reg_res = self._register_user()
        first_refresh = reg_res.data['tokens']['refresh']

        rotate_res = self.client.post(
            self.refresh_url,
            {'refresh': first_refresh},
            format='json',
        )
        self.assertEqual(rotate_res.status_code, status.HTTP_200_OK)
        self.assertIn('refresh', rotate_res.data)
        self.assertNotEqual(rotate_res.data['refresh'], first_refresh)

        reuse_res = self.client.post(
            self.refresh_url,
            {'refresh': first_refresh},
            format='json',
        )
        self.assertEqual(reuse_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_disguised_invalid_image_with_allowed_extension_rejected(self):
        reg_res = self._register_user()
        access = reg_res.data['tokens']['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')

        with override_settings(MEDIA_ROOT=self.temp_media):
            disguised_file = SimpleUploadedFile(
                'fake.png',
                b'this is plain text pretending to be a png',
                content_type='image/png',
            )
            res = self.client.patch(
                self.me_url,
                {'profile_picture': disguised_file},
                format='multipart',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('profile_picture', res.data)

    def test_profile_picture_extension_matches_actual_format(self):
        reg_res = self._register_user()
        access = reg_res.data['tokens']['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')

        with override_settings(MEDIA_ROOT=self.temp_media):
            valid_png = create_test_image_file(name='avatar.png', fmt='PNG')
            png_res = self.client.patch(
                self.me_url,
                {'profile_picture': valid_png},
                format='multipart',
            )
            self.assertEqual(png_res.status_code, status.HTTP_200_OK)

            valid_jpg = create_test_image_file(name='avatar.jpg', fmt='JPEG')
            jpg_res = self.client.patch(
                self.me_url,
                {'profile_picture': valid_jpg},
                format='multipart',
            )
            self.assertEqual(jpg_res.status_code, status.HTTP_200_OK)

            mismatched_png_as_jpg = create_test_image_file(
                name='renamed.jpg',
                fmt='PNG',
            )
            mismatch_res = self.client.patch(
                self.me_url,
                {'profile_picture': mismatched_png_as_jpg},
                format='multipart',
            )
            self.assertEqual(mismatch_res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('profile_picture', mismatch_res.data)

    def test_profile_picture_decompression_bomb_warning_rejected(self):
        reg_res = self._register_user()
        access = reg_res.data['tokens']['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')

        def warn_decompression_bomb(*args, **kwargs):
            warnings.warn(
                'Image size exceeds limit.',
                Image.DecompressionBombWarning,
            )

        with override_settings(MEDIA_ROOT=self.temp_media):
            img_file = create_test_image_file(name='huge.png', fmt='PNG')
            with patch(
                'apps.users.serializers.Image.open',
                side_effect=warn_decompression_bomb,
            ):
                res = self.client.patch(
                    self.me_url,
                    {'profile_picture': img_file},
                    format='multipart',
                )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('profile_picture', res.data)
