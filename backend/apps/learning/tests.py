from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .models import LearningCategory, LearningItem, Topic

User = get_user_model()


class LearningModelTests(TestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(
            username='alice',
            password='strong-password-123',
        )
        self.user2 = User.objects.create_user(
            username='bob',
            password='strong-password-123',
        )

    def test_create_learning_item_and_topics_ordered(self):
        item = LearningItem.objects.create(
            owner=self.user1,
            title='Python',
            category=LearningCategory.TECHNOLOGY,
            description='Core Python programming',
        )
        t2 = Topic.objects.create(learning_item=item, title='Decorators', order=2)
        t1 = Topic.objects.create(learning_item=item, title='Generators', order=1)

        self.assertEqual(str(item), 'Python (Programming & Technology)')
        self.assertEqual(str(t1), 'Python - Generators')
        self.assertEqual(list(item.topics.all()), [t1, t2])

    def test_unique_learning_title_per_owner_case_insensitive(self):
        LearningItem.objects.create(
            owner=self.user1,
            title='Guitar',
            category=LearningCategory.MUSIC,
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                LearningItem.objects.create(
                    owner=self.user1,
                    title='guitar',
                    category=LearningCategory.MUSIC,
                )

        # Another user can create the same learning title independently
        other_item = LearningItem.objects.create(
            owner=self.user2,
            title='Guitar',
            category=LearningCategory.MUSIC,
        )
        self.assertEqual(other_item.owner, self.user2)


class LearningAndTopicAPITests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username='alice',
            email='alice@example.com',
            password='StrongPassword123!',
        )
        self.bob = User.objects.create_user(
            username='bob',
            email='bob@example.com',
            password='StrongPassword123!',
        )
        self.alice_token = str(RefreshToken.for_user(self.alice).access_token)
        self.bob_token = str(RefreshToken.for_user(self.bob).access_token)
        self.list_create_url = reverse('learning:learning-list-create')

    def _auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

    # ------------------------------------------------------------------
    # Authentication checks
    # ------------------------------------------------------------------
    def test_unauthenticated_requests_return_401(self):
        item = LearningItem.objects.create(
            owner=self.alice,
            title='Python',
            category=LearningCategory.TECHNOLOGY,
        )
        topic = Topic.objects.create(learning_item=item, title='Functions', order=1)

        endpoints = [
            ('get', self.list_create_url),
            ('post', self.list_create_url),
            ('get', reverse('learning:learning-detail', args=[item.pk])),
            ('put', reverse('learning:learning-detail', args=[item.pk])),
            ('patch', reverse('learning:learning-detail', args=[item.pk])),
            ('delete', reverse('learning:learning-detail', args=[item.pk])),
            ('get', reverse('learning:learning-topic-list-create', args=[item.pk])),
            ('post', reverse('learning:learning-topic-list-create', args=[item.pk])),
            ('post', reverse('learning:learning-topic-reorder', args=[item.pk])),
            ('get', reverse('learning:topic-detail', args=[topic.pk])),
            ('put', reverse('learning:topic-detail', args=[topic.pk])),
            ('patch', reverse('learning:topic-detail', args=[topic.pk])),
            ('delete', reverse('learning:topic-detail', args=[topic.pk])),
        ]
        for method, url in endpoints:
            res = getattr(self.client, method)(url, {}, format='json')
            self.assertEqual(
                res.status_code,
                status.HTTP_401_UNAUTHORIZED,
                f'{method.upper()} {url} should require auth',
            )

    # ------------------------------------------------------------------
    # LearningItem CRUD, filtering, search, and validation
    # ------------------------------------------------------------------
    def test_learning_item_crud_put_patch_and_owner_immutable(self):
        self._auth(self.alice_token)

        # Create (even if client passes owner=bob.pk, it must assign alice)
        create_res = self.client.post(
            self.list_create_url,
            {
                'title': '  Python  ',
                'category': LearningCategory.TECHNOLOGY,
                'description': 'Backend & scripting',
                'owner': self.bob.pk,
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_res.data['title'], 'Python')
        item_id = create_res.data['id']
        item = LearningItem.objects.get(pk=item_id)
        self.assertEqual(item.owner, self.alice)

        # List returns only alice's items
        LearningItem.objects.create(
            owner=self.bob,
            title='Bob Guitar',
            category=LearningCategory.MUSIC,
        )
        list_res = self.client.get(self.list_create_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 1)
        self.assertEqual(list_res.data[0]['title'], 'Python')

        # Retrieve includes ordered topics
        Topic.objects.create(learning_item=item, title='Decorators', order=2)
        Topic.objects.create(learning_item=item, title='Data Types', order=1)
        detail_url = reverse('learning:learning-detail', args=[item_id])
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [t['title'] for t in detail_res.data['topics']],
            ['Data Types', 'Decorators'],
        )

        # PATCH
        patch_res = self.client.patch(
            detail_url,
            {'description': 'Updated desc', 'owner': self.bob.pk},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['description'], 'Updated desc')
        item.refresh_from_db()
        self.assertEqual(item.owner, self.alice)

        # PUT
        put_res = self.client.put(
            detail_url,
            {
                'title': 'Python 3',
                'category': LearningCategory.TECHNOLOGY,
                'description': 'Full replace',
            },
            format='json',
        )
        self.assertEqual(put_res.status_code, status.HTTP_200_OK)
        self.assertEqual(put_res.data['title'], 'Python 3')

        # DELETE
        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(LearningItem.objects.filter(pk=item_id).exists())

    def test_learning_item_category_filtering_and_case_insensitive_search(self):
        self._auth(self.alice_token)
        LearningItem.objects.create(
            owner=self.alice,
            title='Python Programming',
            category=LearningCategory.TECHNOLOGY,
        )
        LearningItem.objects.create(
            owner=self.alice,
            title='Acoustic Guitar',
            category=LearningCategory.MUSIC,
        )
        LearningItem.objects.create(
            owner=self.bob,
            title='Python for Bob',
            category=LearningCategory.TECHNOLOGY,
        )

        cat_res = self.client.get(f'{self.list_create_url}?category=music')
        self.assertEqual(cat_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(cat_res.data), 1)
        self.assertEqual(cat_res.data[0]['title'], 'Acoustic Guitar')

        # Empty/whitespace category does not filter or break listing
        empty_cat_res = self.client.get(f'{self.list_create_url}?category=   ')
        self.assertEqual(empty_cat_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(empty_cat_res.data), 2)

        # Invalid category returns HTTP 400
        invalid_cat_res = self.client.get(f'{self.list_create_url}?category=invalid_cat')
        self.assertEqual(invalid_cat_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('category', invalid_cat_res.data)

        search_res = self.client.get(f'{self.list_create_url}?search=PYTHON')
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(search_res.data), 1)
        self.assertEqual(search_res.data[0]['title'], 'Python Programming')

    def test_learning_item_validation_and_duplicate_handling(self):
        self._auth(self.alice_token)

        # Invalid category
        bad_cat = self.client.post(
            self.list_create_url,
            {'title': 'Chess', 'category': 'invalid_category'},
            format='json',
        )
        self.assertEqual(bad_cat.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('category', bad_cat.data)

        # Blank title
        blank_title = self.client.post(
            self.list_create_url,
            {'title': '   ', 'category': LearningCategory.HOBBIES},
            format='json',
        )
        self.assertEqual(blank_title.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('title', blank_title.data)

        # Create initial item
        self.client.post(
            self.list_create_url,
            {'title': 'Guitar', 'category': LearningCategory.MUSIC},
            format='json',
        )

        # Case-insensitive duplicate for same user rejected with 400
        dup_res = self.client.post(
            self.list_create_url,
            {'title': 'guitar', 'category': LearningCategory.MUSIC},
            format='json',
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('title', dup_res.data)

        # Same title allowed for another user
        self._auth(self.bob_token)
        bob_res = self.client.post(
            self.list_create_url,
            {'title': 'Guitar', 'category': LearningCategory.MUSIC},
            format='json',
        )
        self.assertEqual(bob_res.status_code, status.HTTP_201_CREATED)

    def test_learning_item_concurrent_integrity_error_returns_400_not_500(self):
        self._auth(self.alice_token)
        with patch(
            'rest_framework.serializers.ModelSerializer.create',
            side_effect=IntegrityError('duplicate key value violates unique constraint'),
        ):
            res = self.client.post(
                self.list_create_url,
                {'title': 'RaceConditionTitle', 'category': LearningCategory.OTHER},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('title', res.data)

    # ------------------------------------------------------------------
    # Topic CRUD, ordering, validation, and cross-user isolation
    # ------------------------------------------------------------------
    def test_topic_crud_ordering_and_validation(self):
        self._auth(self.alice_token)
        item = LearningItem.objects.create(
            owner=self.alice,
            title='Drawing',
            category=LearningCategory.ART,
        )
        other_item = LearningItem.objects.create(
            owner=self.bob,
            title='Bob Drawing',
            category=LearningCategory.ART,
        )
        topics_url = reverse('learning:learning-topic-list-create', args=[item.pk])

        # Blank topic title rejected
        blank_res = self.client.post(
            topics_url,
            {'title': '   ', 'order': 1},
            format='json',
        )
        self.assertEqual(blank_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('title', blank_res.data)

        # Create topics (client-supplied learning_item is ignored)
        t2_res = self.client.post(
            topics_url,
            {'title': 'Shading', 'order': 2, 'learning_item': other_item.pk},
            format='json',
        )
        t1_res = self.client.post(
            topics_url,
            {'title': 'Line Control', 'order': 1},
            format='json',
        )
        self.assertEqual(t2_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(t1_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(t2_res.data['learning_item'], item.pk)

        # List topics returns them in model order
        list_res = self.client.get(topics_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [t['title'] for t in list_res.data],
            ['Line Control', 'Shading'],
        )

        # Retrieve, PATCH, PUT (learning_item cannot be changed), DELETE
        topic_url = reverse('learning:topic-detail', args=[t1_res.data['id']])
        get_res = self.client.get(topic_url)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)

        patch_res = self.client.patch(
            topic_url,
            {'order': 5, 'learning_item': other_item.pk},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['order'], 5)
        self.assertEqual(patch_res.data['learning_item'], item.pk)

        put_res = self.client.put(
            topic_url,
            {'title': 'Line & Form', 'description': 'Basics', 'order': 3},
            format='json',
        )
        self.assertEqual(put_res.status_code, status.HTTP_200_OK)
        self.assertEqual(put_res.data['title'], 'Line & Form')
        self.assertEqual(put_res.data['order'], 3)

        del_res = self.client.delete(topic_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Topic.objects.filter(pk=t1_res.data['id']).exists())

    def test_cross_user_isolation_for_learning_and_topics(self):
        alice_item = LearningItem.objects.create(
            owner=self.alice,
            title='Statistics',
            category=LearningCategory.ACADEMIC,
        )
        alice_topic = Topic.objects.create(
            learning_item=alice_item,
            title='Probability',
            order=1,
        )

        self._auth(self.bob_token)
        # Cannot access, update, or delete Alice's learning item
        item_url = reverse('learning:learning-detail', args=[alice_item.pk])
        self.assertEqual(self.client.get(item_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(item_url, {'title': 'Hacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(item_url).status_code, status.HTTP_404_NOT_FOUND)

        # Cannot list, create, or reorder topics on Alice's learning item
        topics_url = reverse('learning:learning-topic-list-create', args=[alice_item.pk])
        reorder_url = reverse('learning:learning-topic-reorder', args=[alice_item.pk])
        self.assertEqual(self.client.get(topics_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.post(topics_url, {'title': 'Injected'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(
                reorder_url,
                {'topic_ids': [alice_topic.pk]},
                format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Cannot access, update, or delete Alice's topic
        topic_url = reverse('learning:topic-detail', args=[alice_topic.pk])
        self.assertEqual(self.client.get(topic_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(topic_url, {'title': 'Hacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(topic_url).status_code, status.HTTP_404_NOT_FOUND)

    # ------------------------------------------------------------------
    # Atomic topic reordering
    # ------------------------------------------------------------------
    def test_topic_reorder_success_and_validation_failures(self):
        self._auth(self.alice_token)
        item = LearningItem.objects.create(
            owner=self.alice,
            title='Spanish',
            category=LearningCategory.LANGUAGES,
        )
        bob_item = LearningItem.objects.create(
            owner=self.bob,
            title='French',
            category=LearningCategory.LANGUAGES,
        )
        t1 = Topic.objects.create(learning_item=item, title='Alphabet', order=1)
        t2 = Topic.objects.create(learning_item=item, title='Pronouns', order=2)
        t3 = Topic.objects.create(learning_item=item, title='Verbs', order=3)
        foreign_topic = Topic.objects.create(learning_item=bob_item, title='Bonjour', order=1)

        reorder_url = reverse('learning:learning-topic-reorder', args=[item.pk])

        # Duplicate IDs rejected
        dup_res = self.client.post(
            reorder_url,
            {'topic_ids': [t1.pk, t1.pk, t2.pk]},
            format='json',
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Missing IDs rejected
        missing_res = self.client.post(
            reorder_url,
            {'topic_ids': [t2.pk, t1.pk]},
            format='json',
        )
        self.assertEqual(missing_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Foreign topic ID rejected
        foreign_res = self.client.post(
            reorder_url,
            {'topic_ids': [t1.pk, t2.pk, foreign_topic.pk]},
            format='json',
        )
        self.assertEqual(foreign_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Order remains unchanged after validation failures
        self.assertEqual(
            list(item.topics.values_list('id', 'order')),
            [(t1.pk, 1), (t2.pk, 2), (t3.pk, 3)],
        )

        # Successful complete reorder
        ok_res = self.client.post(
            reorder_url,
            {'topic_ids': [t3.pk, t1.pk, t2.pk]},
            format='json',
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [t['id'] for t in ok_res.data],
            [t3.pk, t1.pk, t2.pk],
        )
        self.assertEqual(
            list(item.topics.values_list('id', 'order')),
            [(t3.pk, 1), (t1.pk, 2), (t2.pk, 3)],
        )

    def test_topic_reorder_rolls_back_on_save_failure(self):
        self._auth(self.alice_token)
        item = LearningItem.objects.create(
            owner=self.alice,
            title='Chess',
            category=LearningCategory.HOBBIES,
        )
        t1 = Topic.objects.create(learning_item=item, title='Openings', order=1)
        t2 = Topic.objects.create(learning_item=item, title='Endgames', order=2)
        reorder_url = reverse('learning:learning-topic-reorder', args=[item.pk])

        with patch.object(
            Topic.objects,
            'bulk_update',
            side_effect=RuntimeError('Simulated DB write failure'),
        ):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    reorder_url,
                    {'topic_ids': [t2.pk, t1.pk]},
                    format='json',
                )

        self.assertEqual(
            list(item.topics.values_list('id', 'order')),
            [(t1.pk, 1), (t2.pk, 2)],
        )
