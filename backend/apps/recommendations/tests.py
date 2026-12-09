from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from apps.learning.models import LearningCategory, LearningItem, Topic
from apps.progress.models import TopicCompletion

from .models import Recommendation, RecommendationStatus
from .serializers import RecommendationSerializer
from .services import (
    CURATED_CATALOGUE,
    _build_user_profile_text,
    clear_semantic_cache,
    generate_recommendations_for_user,
)

User = get_user_model()


class RecommendationModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='student1',
            password='strong-password-123',
        )

    def test_create_and_update_recommendation_status(self):
        rec = Recommendation.objects.create(
            user=self.user,
            recommended_title='Django',
            category=LearningCategory.TECHNOLOGY,
            explanation='Natural next step after Python.',
            relevance_score=0.92,
        )
        self.assertEqual(rec.status, RecommendationStatus.PENDING)
        self.assertEqual(str(rec), 'Django (Pending) for student1')

        rec.status = RecommendationStatus.ACCEPTED
        rec.save()
        rec.refresh_from_db()
        self.assertEqual(rec.status, RecommendationStatus.ACCEPTED)

    def test_prevents_recommending_existing_learning_item(self):
        LearningItem.objects.create(
            owner=self.user,
            title='Python',
            category=LearningCategory.TECHNOLOGY,
        )
        rec = Recommendation(
            user=self.user,
            recommended_title='python',
            category=LearningCategory.TECHNOLOGY,
        )
        with self.assertRaises(ValidationError):
            rec.full_clean()

    def test_unique_recommendation_title_per_user(self):
        Recommendation.objects.create(
            user=self.user,
            recommended_title='Statistics',
            category=LearningCategory.ACADEMIC,
        )
        with self.assertRaises(IntegrityError):
            Recommendation.objects.create(
                user=self.user,
                recommended_title='statistics',
                category=LearningCategory.ACADEMIC,
            )

    def test_relevance_score_range_enforced(self):
        rec = Recommendation(
            user=self.user,
            recommended_title='Music Theory',
            category=LearningCategory.MUSIC,
            relevance_score=1.5,
        )
        with self.assertRaises(ValidationError):
            rec.full_clean()

        with self.assertRaises(IntegrityError):
            Recommendation.objects.create(
                user=self.user,
                recommended_title='Music Theory',
                category=LearningCategory.MUSIC,
                relevance_score=-0.1,
            )


@override_settings(SEMANTIC_RECOMMENDATIONS_ENABLED=False)
class RecommendationServiceAndAPITests(APITestCase):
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

        self.list_url = reverse('recommendations:recommendation-list')
        self.generate_url = reverse('recommendations:recommendation-generate')

    def _auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

    # ------------------------------------------------------------------
    # Authentication & method restrictions
    # ------------------------------------------------------------------
    def test_unauthenticated_requests_return_401(self):
        rec = Recommendation.objects.create(
            user=self.alice,
            recommended_title='Django',
            category=LearningCategory.TECHNOLOGY,
            relevance_score=0.9,
        )
        endpoints = [
            ('get', self.list_url),
            ('post', self.generate_url),
            ('get', reverse('recommendations:recommendation-detail', args=[rec.pk])),
            ('post', reverse('recommendations:recommendation-accept', args=[rec.pk])),
            ('post', reverse('recommendations:recommendation-dismiss', args=[rec.pk])),
        ]
        for method, url in endpoints:
            res = getattr(self.client, method)(url, {}, format='json')
            self.assertEqual(
                res.status_code,
                status.HTTP_401_UNAUTHORIZED,
                f'{method.upper()} {url} should require auth',
            )

    def test_post_on_recommendation_list_not_allowed(self):
        self._auth(self.alice_token)
        res = self.client.post(
            self.list_url,
            {
                'recommended_title': 'Injected',
                'category': LearningCategory.OTHER,
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    # ------------------------------------------------------------------
    # Cold-start, personalization, and exclusions
    # ------------------------------------------------------------------
    def test_initial_recommendations_for_new_user_and_no_duplicates_on_repeat_get(self):
        self._auth(self.alice_token)

        first_res = self.client.get(self.list_url)
        self.assertEqual(first_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(first_res.data), 5)

        categories = {item['category'] for item in first_res.data}
        self.assertGreaterEqual(len(categories), 3)
        for item in first_res.data:
            self.assertEqual(item['status'], RecommendationStatus.PENDING)
            self.assertTrue(item['explanation'])
            self.assertGreaterEqual(item['relevance_score'], 0.0)
            self.assertLessEqual(item['relevance_score'], 1.0)

        # Second GET does not duplicate records
        second_res = self.client.get(self.list_url)
        self.assertEqual(second_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(second_res.data), 5)
        self.assertEqual(Recommendation.objects.filter(user=self.alice).count(), 5)

    def test_recommendations_personalized_by_interests(self):
        self.alice.profile.interests = ['Guitar']
        self.alice.profile.save()

        recs = generate_recommendations_for_user(self.alice, limit=5)
        titles = [rec.recommended_title for rec in recs]
        self.assertIn('Music Theory', titles)
        music_rec = next(r for r in recs if r.recommended_title == 'Music Theory')
        self.assertIn('guitar', music_rec.explanation.lower())

    def test_recommendations_personalized_by_learning_activity_and_excludes_existing(self):
        py_item = LearningItem.objects.create(
            owner=self.alice,
            title='python',  # lowercase to verify case-insensitive exclusion
            category=LearningCategory.TECHNOLOGY,
        )
        # Also already has 'Django' -> must be excluded
        LearningItem.objects.create(
            owner=self.alice,
            title='django',
            category=LearningCategory.TECHNOLOGY,
        )
        topic = Topic.objects.create(learning_item=py_item, title='Functions')
        TopicCompletion.objects.create(
            user=self.alice,
            topic=topic,
            completed_date=date(2026, 12, 5),
        )

        recs = generate_recommendations_for_user(self.alice, limit=5)
        titles = [rec.recommended_title for rec in recs]
        self.assertNotIn('Django', titles)
        self.assertIn('FastAPI', titles)
        fastapi_rec = next(r for r in recs if r.recommended_title == 'FastAPI')
        self.assertIn('active progress in python', fastapi_rec.explanation.lower())

    def test_excludes_accepted_and_dismissed_recommendations_and_exhaustion(self):
        self._auth(self.alice_token)

        # Pre-populate all curated titles as dismissed/accepted except one
        for candidate in CURATED_CATALOGUE[:-1]:
            Recommendation.objects.create(
                user=self.alice,
                recommended_title=candidate.title,
                category=candidate.category,
                status=RecommendationStatus.DISMISSED,
                relevance_score=0.5,
            )

        res1 = self.client.post(self.generate_url, {'limit': 5}, format='json')
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res1.data['generated_count'], 1)
        self.assertEqual(
            res1.data['recommendations'][0]['recommended_title'],
            CURATED_CATALOGUE[-1].title,
        )

        # Second generate when no eligible titles remain
        res2 = self.client.post(self.generate_url, {'limit': 5}, format='json')
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data['generated_count'], 0)
        self.assertEqual(res2.data['recommendations'], [])

    def test_generate_skips_concurrent_integrity_error_safely(self):
        with patch.object(
            Recommendation.objects,
            'create',
            side_effect=IntegrityError('duplicate recommendation'),
        ):
            created = generate_recommendations_for_user(self.alice, limit=3)
        self.assertEqual(created, [])

    # ------------------------------------------------------------------
    # Accept & Dismiss workflows
    # ------------------------------------------------------------------
    def test_accept_recommendation_creates_learning_item_and_blocks_repeat(self):
        self._auth(self.alice_token)
        rec = Recommendation.objects.create(
            user=self.alice,
            recommended_title='Digital Illustration',
            category=LearningCategory.ART,
            explanation='Great next step after Drawing.',
            relevance_score=0.88,
        )
        accept_url = reverse('recommendations:recommendation-accept', args=[rec.pk])

        res = self.client.post(accept_url, {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['recommendation']['status'], RecommendationStatus.ACCEPTED)
        self.assertEqual(res.data['learning_item']['title'], 'Digital Illustration')
        self.assertEqual(res.data['learning_item']['category'], LearningCategory.ART)

        rec.refresh_from_db()
        self.assertEqual(rec.status, RecommendationStatus.ACCEPTED)
        self.assertTrue(
            LearningItem.objects.filter(
                owner=self.alice,
                title='Digital Illustration',
            ).exists()
        )

        # Repeated acceptance fails with 400
        repeat_res = self.client.post(accept_url, {}, format='json')
        self.assertEqual(repeat_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Dismissing an already-accepted recommendation fails with 400
        dismiss_url = reverse('recommendations:recommendation-dismiss', args=[rec.pk])
        self.assertEqual(
            self.client.post(dismiss_url, {}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_accept_fails_when_learning_item_already_exists_or_integrity_error(self):
        self._auth(self.alice_token)
        LearningItem.objects.create(
            owner=self.alice,
            title='statistics',
            category=LearningCategory.ACADEMIC,
        )
        rec = Recommendation.objects.create(
            user=self.alice,
            recommended_title='Statistics',
            category=LearningCategory.ACADEMIC,
            relevance_score=0.8,
        )
        accept_url = reverse('recommendations:recommendation-accept', args=[rec.pk])

        res = self.client.post(accept_url, {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        rec.refresh_from_db()
        self.assertEqual(rec.status, RecommendationStatus.PENDING)

        # Concurrent IntegrityError when creating LearningItem returns 400, not 500
        rec2 = Recommendation.objects.create(
            user=self.alice,
            recommended_title='Music Theory',
            category=LearningCategory.MUSIC,
            relevance_score=0.75,
        )
        with patch.object(
            LearningItem.objects,
            'create',
            side_effect=IntegrityError('duplicate learning item'),
        ):
            race_res = self.client.post(
                reverse('recommendations:recommendation-accept', args=[rec2.pk]),
                {},
                format='json',
            )
        self.assertEqual(race_res.status_code, status.HTTP_400_BAD_REQUEST)
        rec2.refresh_from_db()
        self.assertEqual(rec2.status, RecommendationStatus.PENDING)

    def test_dismiss_recommendation_and_block_repeat(self):
        self._auth(self.alice_token)
        rec = Recommendation.objects.create(
            user=self.alice,
            recommended_title='Chess Strategy',
            category=LearningCategory.HOBBIES,
            relevance_score=0.62,
        )
        dismiss_url = reverse('recommendations:recommendation-dismiss', args=[rec.pk])

        res = self.client.post(dismiss_url, {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['status'], RecommendationStatus.DISMISSED)

        # Repeated dismiss fails with 400
        self.assertEqual(
            self.client.post(dismiss_url, {}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Accepting dismissed recommendation fails with 400
        accept_url = reverse('recommendations:recommendation-accept', args=[rec.pk])
        self.assertEqual(
            self.client.post(accept_url, {}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    # ------------------------------------------------------------------
    # Cross-user isolation & serializer read-only enforcement
    # ------------------------------------------------------------------
    def test_cross_user_isolation(self):
        alice_rec = Recommendation.objects.create(
            user=self.alice,
            recommended_title='Django',
            category=LearningCategory.TECHNOLOGY,
            relevance_score=0.9,
        )
        self._auth(self.bob_token)

        self.assertEqual(
            self.client.get(
                reverse('recommendations:recommendation-detail', args=[alice_rec.pk])
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(
                reverse('recommendations:recommendation-accept', args=[alice_rec.pk]),
                {},
                format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(
                reverse('recommendations:recommendation-dismiss', args=[alice_rec.pk]),
                {},
                format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        alice_rec.refresh_from_db()
        self.assertEqual(alice_rec.status, RecommendationStatus.PENDING)

    def test_recommendation_serializer_fields_are_read_only(self):
        rec = Recommendation.objects.create(
            user=self.alice,
            recommended_title='Django',
            category=LearningCategory.TECHNOLOGY,
            explanation='Original',
            relevance_score=0.8,
        )
        serializer = RecommendationSerializer(
            instance=rec,
            data={
                'recommended_title': 'Tampered',
                'category': LearningCategory.ART,
                'explanation': 'Tampered',
                'relevance_score': 0.1,
                'status': RecommendationStatus.ACCEPTED,
                'user': self.bob.pk,
            },
            partial=True,
        )
        self.assertTrue(serializer.is_valid())
        updated = serializer.save()
        self.assertEqual(updated.recommended_title, 'Django')
        self.assertEqual(updated.category, LearningCategory.TECHNOLOGY)
        self.assertEqual(updated.explanation, 'Original')
        self.assertEqual(updated.relevance_score, 0.8)
        self.assertEqual(updated.status, RecommendationStatus.PENDING)
        self.assertEqual(updated.user, self.alice)


@override_settings(
    SEMANTIC_RECOMMENDATIONS_ENABLED=True,
    SENTENCE_TRANSFORMER_MODEL='sentence-transformers/all-MiniLM-L6-v2',
)
class SemanticRecommendationTests(TestCase):
    def setUp(self):
        clear_semantic_cache()
        self.alice = User.objects.create_user(
            username='semantic_alice',
            email='semantic_alice@example.com',
            password='StrongPassword123!',
        )
        self.bob = User.objects.create_user(
            username='semantic_bob',
            email='semantic_bob@example.com',
            password='StrongPassword123!',
        )

    def tearDown(self):
        clear_semantic_cache()

    def test_catalogue_size_uniqueness_and_category_coverage(self):
        self.assertGreaterEqual(len(CURATED_CATALOGUE), 80)
        self.assertLessEqual(len(CURATED_CATALOGUE), 100)

        lower_titles = [c.title.strip().lower() for c in CURATED_CATALOGUE]
        self.assertEqual(len(lower_titles), len(set(lower_titles)))

        categories_present = {c.category for c in CURATED_CATALOGUE}
        self.assertEqual(categories_present, set(LearningCategory.values))

    def test_user_profile_text_includes_interests_items_topics_and_activity(self):
        item = LearningItem.objects.create(
            owner=self.alice,
            title='Backend Engineering',
            category=LearningCategory.TECHNOLOGY,
            description='Building web services',
        )
        topic = Topic.objects.create(
            learning_item=item,
            title='REST APIs',
            description='JSON endpoints and auth',
        )
        TopicCompletion.objects.create(
            user=self.alice,
            topic=topic,
            completed_date=date(2026, 12, 5),
        )
        self.alice.profile.interests = ['Web Servers']
        self.alice.profile.save()

        profile_text = _build_user_profile_text(
            interests=self.alice.profile.interests,
            learning_items=list(
                LearningItem.objects.filter(owner=self.alice).prefetch_related('topics')
            ),
            completions_by_item={item.id: 1},
        )
        self.assertIn('Web Servers', profile_text)
        self.assertIn('Backend Engineering', profile_text)
        self.assertIn('Building web services', profile_text)
        self.assertIn('REST APIs', profile_text)
        self.assertIn('JSON endpoints and auth', profile_text)
        self.assertIn('active completions: 1', profile_text)

    def test_semantic_scoring_boosts_similar_candidates_and_caches_model(self):
        self.alice.profile.interests = ['building backend web services']
        self.alice.profile.save()
        self.bob.profile.interests = ['building backend web services']
        self.bob.profile.save()

        def fake_encode(texts):
            vectors = []
            for text in texts:
                lower = text.lower()
                if (
                    'building backend web services' in lower
                    or 'django' in lower
                    or 'fastapi' in lower
                ):
                    vectors.append([1.0, 0.0, 0.0])
                else:
                    vectors.append([0.0, 1.0, 0.0])
            return vectors

        with patch('sentence_transformers.SentenceTransformer') as mock_st_cls:
            mock_model = mock_st_cls.return_value
            mock_model.encode.side_effect = fake_encode

            recs_alice = generate_recommendations_for_user(self.alice, limit=5)
            recs_bob = generate_recommendations_for_user(self.bob, limit=5)

        # Model instantiated once and catalogue encoded once across both users
        self.assertEqual(mock_st_cls.call_count, 1)
        # encode calls: 1 catalogue + 1 alice profile + 1 bob profile = 3
        self.assertEqual(mock_model.encode.call_count, 3)

        alice_titles = [r.recommended_title for r in recs_alice]
        self.assertIn('Django', alice_titles)
        self.assertIn('FastAPI', alice_titles)
        for rec in recs_alice:
            self.assertGreaterEqual(rec.relevance_score, 0.0)
            self.assertLessEqual(rec.relevance_score, 1.0)
        self.assertEqual(len(recs_bob), 5)

    def test_fallback_when_model_load_or_encode_fails(self):
        self.alice.profile.interests = ['Guitar']
        self.alice.profile.save()

        with patch(
            'sentence_transformers.SentenceTransformer',
            side_effect=OSError('Model download failed'),
        ):
            recs = generate_recommendations_for_user(self.alice, limit=5)

        self.assertEqual(len(recs), 5)
        self.assertIn('Music Theory', [r.recommended_title for r in recs])

        clear_semantic_cache()
        self.bob.profile.interests = ['Guitar']
        self.bob.profile.save()

        with patch('sentence_transformers.SentenceTransformer') as mock_st_cls:
            mock_st_cls.return_value.encode.side_effect = RuntimeError('Encoding error')
            recs_bob = generate_recommendations_for_user(self.bob, limit=5)

        self.assertEqual(len(recs_bob), 5)
        self.assertIn('Music Theory', [r.recommended_title for r in recs_bob])
