import logging
import threading
from dataclasses import dataclass
from typing import Any

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count

from apps.learning.models import LearningCategory, LearningItem
from apps.progress.models import TopicCompletion
from apps.users.models import UserProfile

from .models import Recommendation

logger = logging.getLogger(__name__)

_model_lock = threading.Lock()
_cached_model_name: str | None = None
_cached_model: Any = None
_cached_embeddings_model_name: str | None = None
_cached_candidate_embeddings: Any = None


@dataclass(frozen=True)
class LearningAreaCandidate:
    title: str
    category: str
    keywords: tuple[str, ...]
    related_titles: tuple[str, ...]
    starter_priority: float
    default_explanation: str


CURATED_CATALOGUE: tuple[LearningAreaCandidate, ...] = (
    # Programming & Technology (10)
    LearningAreaCandidate(
        title='Django',
        category=LearningCategory.TECHNOLOGY,
        keywords=('python', 'backend', 'web', 'api', 'orm', 'programming'),
        related_titles=('python', 'sql & databases', 'fastapi'),
        starter_priority=0.72,
        default_explanation='Build full-featured web backends and REST APIs with Python.',
    ),
    LearningAreaCandidate(
        title='FastAPI',
        category=LearningCategory.TECHNOLOGY,
        keywords=('python', 'api', 'async', 'backend', 'microservices'),
        related_titles=('python', 'django'),
        starter_priority=0.64,
        default_explanation='Build high-performance asynchronous Python APIs.',
    ),
    LearningAreaCandidate(
        title='Data Analysis',
        category=LearningCategory.TECHNOLOGY,
        keywords=('python', 'data', 'pandas', 'analytics', 'charts', 'excel'),
        related_titles=('python', 'statistics', 'sql & databases'),
        starter_priority=0.68,
        default_explanation='Turn raw datasets into clear insights and visualizations.',
    ),
    LearningAreaCandidate(
        title='SQL & Databases',
        category=LearningCategory.TECHNOLOGY,
        keywords=('sql', 'database', 'postgres', 'backend', 'data', 'queries'),
        related_titles=('python', 'django', 'data analysis'),
        starter_priority=0.66,
        default_explanation='Master relational data modeling and efficient querying.',
    ),
    LearningAreaCandidate(
        title='Web Development',
        category=LearningCategory.TECHNOLOGY,
        keywords=('html', 'css', 'javascript', 'react', 'frontend', 'web'),
        related_titles=('ui design fundamentals', 'django', 'react'),
        starter_priority=0.74,
        default_explanation='Learn how modern interactive web interfaces are built.',
    ),
    LearningAreaCandidate(
        title='React',
        category=LearningCategory.TECHNOLOGY,
        keywords=('javascript', 'frontend', 'ui', 'components', 'web', 'spa'),
        related_titles=('web development', 'typescript', 'ui design fundamentals'),
        starter_priority=0.67,
        default_explanation='Build modular, interactive user interfaces with reusable components.',
    ),
    LearningAreaCandidate(
        title='TypeScript',
        category=LearningCategory.TECHNOLOGY,
        keywords=('javascript', 'types', 'frontend', 'backend', 'web', 'nodejs'),
        related_titles=('react', 'web development'),
        starter_priority=0.61,
        default_explanation='Add static type safety and maintainability to JavaScript applications.',
    ),
    LearningAreaCandidate(
        title='Git & Version Control',
        category=LearningCategory.TECHNOLOGY,
        keywords=('git', 'github', 'version control', 'collaboration', 'coding'),
        related_titles=('python', 'web development', 'linux fundamentals'),
        starter_priority=0.65,
        default_explanation='Track code changes, manage branches, and collaborate cleanly.',
    ),
    LearningAreaCandidate(
        title='Linux Fundamentals',
        category=LearningCategory.TECHNOLOGY,
        keywords=('linux', 'shell', 'bash', 'terminal', 'devops', 'server'),
        related_titles=('git & version control', 'docker & containers', 'cloud computing'),
        starter_priority=0.60,
        default_explanation='Navigate the command line, manage permissions, and automate tasks.',
    ),
    LearningAreaCandidate(
        title='Docker & Containers',
        category=LearningCategory.TECHNOLOGY,
        keywords=('docker', 'containers', 'devops', 'deployment', 'cloud'),
        related_titles=('linux fundamentals', 'django', 'cloud computing'),
        starter_priority=0.58,
        default_explanation='Package applications consistently for local development and deployment.',
    ),
    # Academic Subjects (10)
    LearningAreaCandidate(
        title='Statistics',
        category=LearningCategory.ACADEMIC,
        keywords=('math', 'mathematics', 'probability', 'data', 'analytics'),
        related_titles=('mathematics', 'data science', 'data analysis'),
        starter_priority=0.70,
        default_explanation='Strengthen your quantitative reasoning and probability skills.',
    ),
    LearningAreaCandidate(
        title='Data Science',
        category=LearningCategory.ACADEMIC,
        keywords=('statistics', 'python', 'machine learning', 'math', 'data'),
        related_titles=('mathematics', 'statistics', 'python', 'data analysis'),
        starter_priority=0.65,
        default_explanation='Combine statistics and programming to model real-world data.',
    ),
    LearningAreaCandidate(
        title='Linear Algebra',
        category=LearningCategory.ACADEMIC,
        keywords=('math', 'mathematics', 'vectors', 'matrices', 'graphics'),
        related_titles=('mathematics', 'data science', 'statistics'),
        starter_priority=0.58,
        default_explanation='Core mathematical foundation for graphics, physics, and ML.',
    ),
    LearningAreaCandidate(
        title='Calculus',
        category=LearningCategory.ACADEMIC,
        keywords=('math', 'mathematics', 'derivatives', 'integrals', 'physics'),
        related_titles=('mathematics', 'linear algebra', 'physics'),
        starter_priority=0.59,
        default_explanation='Understand rates of change, optimization, and continuous systems.',
    ),
    LearningAreaCandidate(
        title='Physics',
        category=LearningCategory.ACADEMIC,
        keywords=('science', 'mechanics', 'energy', 'motion', 'math'),
        related_titles=('calculus', 'mathematics', 'astronomy'),
        starter_priority=0.60,
        default_explanation='Explore how matter, forces, and energy govern the physical world.',
    ),
    LearningAreaCandidate(
        title='Economics',
        category=LearningCategory.ACADEMIC,
        keywords=('finance', 'markets', 'microeconomics', 'macroeconomics', 'policy'),
        related_titles=('statistics', 'personal finance', 'data analysis'),
        starter_priority=0.62,
        default_explanation='Understand incentives, markets, and resource allocation.',
    ),
    LearningAreaCandidate(
        title='Psychology',
        category=LearningCategory.ACADEMIC,
        keywords=('behavior', 'cognition', 'mind', 'habits', 'human', 'science'),
        related_titles=('mindfulness & focus', 'critical thinking', 'public speaking'),
        starter_priority=0.66,
        default_explanation='Learn how human perception, memory, and decision-making work.',
    ),
    LearningAreaCandidate(
        title='World History',
        category=LearningCategory.ACADEMIC,
        keywords=('history', 'civilizations', 'culture', 'politics', 'reading'),
        related_titles=('economics', 'critical thinking'),
        starter_priority=0.57,
        default_explanation='Trace major historical events and how they shaped modern societies.',
    ),
    LearningAreaCandidate(
        title='Biology',
        category=LearningCategory.ACADEMIC,
        keywords=('science', 'cells', 'genetics', 'ecology', 'anatomy'),
        related_titles=('psychology', 'nutrition & wellness'),
        starter_priority=0.58,
        default_explanation='Study living organisms, genetics, and biological systems.',
    ),
    LearningAreaCandidate(
        title='Astronomy',
        category=LearningCategory.ACADEMIC,
        keywords=('space', 'stars', 'planets', 'astrophysics', 'science'),
        related_titles=('physics', 'photography'),
        starter_priority=0.56,
        default_explanation='Discover celestial mechanics, galaxies, and observational astronomy.',
    ),
    # Languages (10)
    LearningAreaCandidate(
        title='Spanish',
        category=LearningCategory.LANGUAGES,
        keywords=('language', 'spanish', 'speaking', 'travel', 'vocabulary'),
        related_titles=('french', 'english', 'italian'),
        starter_priority=0.71,
        default_explanation='One of the most widely spoken languages for travel and work.',
    ),
    LearningAreaCandidate(
        title='Japanese',
        category=LearningCategory.LANGUAGES,
        keywords=('language', 'japanese', 'anime', 'culture', 'kanji'),
        related_titles=('drawing', 'digital illustration', 'korean'),
        starter_priority=0.60,
        default_explanation='Explore Japanese reading, writing, and everyday conversation.',
    ),
    LearningAreaCandidate(
        title='Business Communication',
        category=LearningCategory.LANGUAGES,
        keywords=('english', 'writing', 'communication', 'career', 'email'),
        related_titles=('english', 'public speaking', 'project management'),
        starter_priority=0.63,
        default_explanation='Communicate clearly and persuasively in professional settings.',
    ),
    LearningAreaCandidate(
        title='French',
        category=LearningCategory.LANGUAGES,
        keywords=('language', 'french', 'speaking', 'grammar', 'travel'),
        related_titles=('spanish', 'italian', 'cooking fundamentals'),
        starter_priority=0.64,
        default_explanation='Build conversational fluency and reading skills in French.',
    ),
    LearningAreaCandidate(
        title='German',
        category=LearningCategory.LANGUAGES,
        keywords=('language', 'german', 'speaking', 'grammar', 'engineering'),
        related_titles=('english', 'french', 'spanish'),
        starter_priority=0.59,
        default_explanation='Learn structured German grammar and practical everyday dialogue.',
    ),
    LearningAreaCandidate(
        title='Korean',
        category=LearningCategory.LANGUAGES,
        keywords=('language', 'korean', 'hangul', 'culture', 'speaking'),
        related_titles=('japanese', 'mandarin chinese'),
        starter_priority=0.61,
        default_explanation='Master Hangul reading and foundational Korean conversation.',
    ),
    LearningAreaCandidate(
        title='Mandarin Chinese',
        category=LearningCategory.LANGUAGES,
        keywords=('language', 'chinese', 'mandarin', 'tones', 'characters'),
        related_titles=('japanese', 'korean'),
        starter_priority=0.58,
        default_explanation='Develop tonal pronunciation and essential Mandarin vocabulary.',
    ),
    LearningAreaCandidate(
        title='Italian',
        category=LearningCategory.LANGUAGES,
        keywords=('language', 'italian', 'travel', 'culture', 'speaking'),
        related_titles=('spanish', 'french', 'cooking fundamentals'),
        starter_priority=0.57,
        default_explanation='Learn expressive Italian conversation, grammar, and pronunciation.',
    ),
    LearningAreaCandidate(
        title='Creative Writing',
        category=LearningCategory.LANGUAGES,
        keywords=('writing', 'storytelling', 'fiction', 'english', 'journaling'),
        related_titles=('english', 'business communication', 'journaling & reflection'),
        starter_priority=0.62,
        default_explanation='Craft compelling stories, characters, and vivid prose.',
    ),
    LearningAreaCandidate(
        title='Technical Writing',
        category=LearningCategory.LANGUAGES,
        keywords=('writing', 'documentation', 'clarity', 'engineering', 'english'),
        related_titles=('business communication', 'django', 'web development'),
        starter_priority=0.59,
        default_explanation='Write clear tutorials, architecture notes, and user documentation.',
    ),
    # Art & Drawing (10)
    LearningAreaCandidate(
        title='Digital Illustration',
        category=LearningCategory.ART,
        keywords=('drawing', 'art', 'sketching', 'illustration', 'design'),
        related_titles=('drawing', 'color theory', 'ui design fundamentals'),
        starter_priority=0.69,
        default_explanation='Bring your sketching and visual storytelling skills to digital tools.',
    ),
    LearningAreaCandidate(
        title='Color Theory',
        category=LearningCategory.ART,
        keywords=('art', 'drawing', 'painting', 'design', 'color'),
        related_titles=('drawing', 'digital illustration', 'photography'),
        starter_priority=0.61,
        default_explanation='Understand harmony, contrast, and mood in visual art.',
    ),
    LearningAreaCandidate(
        title='UI Design Fundamentals',
        category=LearningCategory.ART,
        keywords=('design', 'ui', 'ux', 'web', 'layout', 'typography'),
        related_titles=('web development', 'digital illustration', 'color theory'),
        starter_priority=0.62,
        default_explanation='Design clean, accessible interfaces with strong visual hierarchy.',
    ),
    LearningAreaCandidate(
        title='Watercolor Painting',
        category=LearningCategory.ART,
        keywords=('painting', 'art', 'watercolor', 'brushwork', 'sketching'),
        related_titles=('drawing', 'color theory', 'urban sketching'),
        starter_priority=0.60,
        default_explanation='Explore washes, layering, and expressive watercolor techniques.',
    ),
    LearningAreaCandidate(
        title='Character Design',
        category=LearningCategory.ART,
        keywords=('drawing', 'characters', 'anatomy', 'illustration', 'concept art'),
        related_titles=('drawing', 'digital illustration', 'figure drawing'),
        starter_priority=0.59,
        default_explanation='Design memorable silhouettes, proportions, and expressive poses.',
    ),
    LearningAreaCandidate(
        title='Figure Drawing',
        category=LearningCategory.ART,
        keywords=('drawing', 'anatomy', 'gesture', 'portrait', 'sketching'),
        related_titles=('drawing', 'character design', 'digital illustration'),
        starter_priority=0.58,
        default_explanation='Build confidence with gesture, anatomy, and human proportions.',
    ),
    LearningAreaCandidate(
        title='Graphic Design',
        category=LearningCategory.ART,
        keywords=('design', 'typography', 'branding', 'layout', 'posters'),
        related_titles=('ui design fundamentals', 'color theory', 'typography'),
        starter_priority=0.63,
        default_explanation='Combine layout, imagery, and type to communicate visual ideas.',
    ),
    LearningAreaCandidate(
        title='Typography',
        category=LearningCategory.ART,
        keywords=('fonts', 'lettering', 'design', 'layout', 'readability'),
        related_titles=('graphic design', 'ui design fundamentals', 'calligraphy'),
        starter_priority=0.56,
        default_explanation='Master font pairing, spacing, and visual hierarchy in text.',
    ),
    LearningAreaCandidate(
        title='Calligraphy',
        category=LearningCategory.ART,
        keywords=('lettering', 'handwriting', 'ink', 'art', 'brush pen'),
        related_titles=('typography', 'watercolor painting', 'drawing'),
        starter_priority=0.55,
        default_explanation='Practice rhythmic pen strokes and expressive hand lettering.',
    ),
    LearningAreaCandidate(
        title='3D Modeling Basics',
        category=LearningCategory.ART,
        keywords=('3d', 'blender', 'modeling', 'rendering', 'sculpting'),
        related_titles=('digital illustration', 'linear algebra', 'character design'),
        starter_priority=0.60,
        default_explanation='Create, texture, and light 3D objects for games or animation.',
    ),
    # Music & Instruments (10)
    LearningAreaCandidate(
        title='Music Theory',
        category=LearningCategory.MUSIC,
        keywords=('guitar', 'piano', 'music', 'chords', 'scales', 'composition'),
        related_titles=('guitar', 'piano fundamentals', 'ear training'),
        starter_priority=0.67,
        default_explanation='Understand scales, chord progressions, and harmony behind songs.',
    ),
    LearningAreaCandidate(
        title='Ear Training',
        category=LearningCategory.MUSIC,
        keywords=('music', 'guitar', 'piano', 'singing', 'rhythm', 'pitch'),
        related_titles=('guitar', 'music theory', 'piano fundamentals'),
        starter_priority=0.59,
        default_explanation='Recognize intervals, chords, and melodies by ear.',
    ),
    LearningAreaCandidate(
        title='Piano Fundamentals',
        category=LearningCategory.MUSIC,
        keywords=('music', 'piano', 'keyboard', 'chords'),
        related_titles=('music theory', 'guitar', 'ear training'),
        starter_priority=0.60,
        default_explanation='Build foundational keyboard technique and two-hand coordination.',
    ),
    LearningAreaCandidate(
        title='Songwriting',
        category=LearningCategory.MUSIC,
        keywords=('music', 'lyrics', 'melody', 'chords', 'guitar', 'piano'),
        related_titles=('music theory', 'guitar', 'creative writing'),
        starter_priority=0.61,
        default_explanation='Turn melodies, lyrics, and chord progressions into complete songs.',
    ),
    LearningAreaCandidate(
        title='Music Production',
        category=LearningCategory.MUSIC,
        keywords=('daw', 'mixing', 'beats', 'audio', 'synth', 'recording'),
        related_titles=('music theory', 'songwriting', 'sound design'),
        starter_priority=0.64,
        default_explanation='Record, arrange, and mix tracks in a digital audio workstation.',
    ),
    LearningAreaCandidate(
        title='Vocal Technique',
        category=LearningCategory.MUSIC,
        keywords=('singing', 'voice', 'breath', 'pitch', 'music'),
        related_titles=('ear training', 'songwriting', 'music theory'),
        starter_priority=0.58,
        default_explanation='Strengthen breath control, pitch accuracy, and vocal range.',
    ),
    LearningAreaCandidate(
        title='Rhythm & Drumming',
        category=LearningCategory.MUSIC,
        keywords=('drums', 'percussion', 'tempo', 'groove', 'music'),
        related_titles=('ear training', 'music production', 'guitar'),
        starter_priority=0.57,
        default_explanation='Develop steady timing, limb independence, and rhythmic feel.',
    ),
    LearningAreaCandidate(
        title='Fingerstyle Guitar',
        category=LearningCategory.MUSIC,
        keywords=('guitar', 'acoustic', 'fingerpicking', 'chords', 'music'),
        related_titles=('guitar', 'music theory', 'ear training'),
        starter_priority=0.59,
        default_explanation='Play melody and accompaniment together on acoustic guitar.',
    ),
    LearningAreaCandidate(
        title='Ukulele Basics',
        category=LearningCategory.MUSIC,
        keywords=('ukulele', 'strumming', 'chords', 'music', 'guitar'),
        related_titles=('guitar', 'music theory', 'songwriting'),
        starter_priority=0.56,
        default_explanation='Learn approachable chords and strumming patterns on the ukulele.',
    ),
    LearningAreaCandidate(
        title='Sound Design',
        category=LearningCategory.MUSIC,
        keywords=('synthesis', 'audio', 'effects', 'music production', 'sound'),
        related_titles=('music production', '3d modeling basics'),
        starter_priority=0.55,
        default_explanation='Shape synthesizers, textures, and audio effects from scratch.',
    ),
    # Sports & Fitness (10)
    LearningAreaCandidate(
        title='Strength Training',
        category=LearningCategory.SPORTS,
        keywords=('fitness', 'gym', 'workout', 'health', 'sports'),
        related_titles=('yoga & mobility', 'running & endurance', 'calisthenics'),
        starter_priority=0.65,
        default_explanation='Develop functional strength, posture, and progressive training habits.',
    ),
    LearningAreaCandidate(
        title='Yoga & Mobility',
        category=LearningCategory.SPORTS,
        keywords=('fitness', 'yoga', 'flexibility', 'stretching', 'mindfulness'),
        related_titles=('strength training', 'mindfulness & focus', 'pilates'),
        starter_priority=0.64,
        default_explanation='Improve flexibility, balance, and recovery.',
    ),
    LearningAreaCandidate(
        title='Running & Endurance',
        category=LearningCategory.SPORTS,
        keywords=('running', 'cardio', 'marathon', 'stamina', 'fitness'),
        related_titles=('strength training', 'cycling', 'nutrition & wellness'),
        starter_priority=0.62,
        default_explanation='Build aerobic capacity, pacing discipline, and injury-free mileage.',
    ),
    LearningAreaCandidate(
        title='Calisthenics',
        category=LearningCategory.SPORTS,
        keywords=('bodyweight', 'fitness', 'pullups', 'core', 'strength'),
        related_titles=('strength training', 'yoga & mobility'),
        starter_priority=0.61,
        default_explanation='Master bodyweight strength skills without heavy gym equipment.',
    ),
    LearningAreaCandidate(
        title='Swimming Technique',
        category=LearningCategory.SPORTS,
        keywords=('swimming', 'cardio', 'breathing', 'strokes', 'fitness'),
        related_titles=('running & endurance', 'yoga & mobility'),
        starter_priority=0.58,
        default_explanation='Refine stroke efficiency, breathing rhythm, and lap endurance.',
    ),
    LearningAreaCandidate(
        title='Badminton Skills',
        category=LearningCategory.SPORTS,
        keywords=('badminton', 'racquet', 'footwork', 'agility', 'sports'),
        related_titles=('table tennis', 'running & endurance'),
        starter_priority=0.57,
        default_explanation='Improve footwork, smash mechanics, and net-play tactics.',
    ),
    LearningAreaCandidate(
        title='Basketball Fundamentals',
        category=LearningCategory.SPORTS,
        keywords=('basketball', 'shooting', 'dribbling', 'sports', 'agility'),
        related_titles=('strength training', 'running & endurance'),
        starter_priority=0.59,
        default_explanation='Practice ball handling, shooting form, and defensive footwork.',
    ),
    LearningAreaCandidate(
        title='Cycling',
        category=LearningCategory.SPORTS,
        keywords=('cycling', 'bike', 'endurance', 'cardio', 'fitness'),
        related_titles=('running & endurance', 'strength training'),
        starter_priority=0.56,
        default_explanation='Build lower-body stamina, cadence control, and route pacing.',
    ),
    LearningAreaCandidate(
        title='Pilates',
        category=LearningCategory.SPORTS,
        keywords=('core', 'posture', 'flexibility', 'fitness', 'mobility'),
        related_titles=('yoga & mobility', 'calisthenics'),
        starter_priority=0.57,
        default_explanation='Strengthen deep core muscles, stability, and spinal alignment.',
    ),
    LearningAreaCandidate(
        title='Table Tennis',
        category=LearningCategory.SPORTS,
        keywords=('ping pong', 'reflexes', 'spin', 'sports', 'agility'),
        related_titles=('badminton skills', 'chess strategy'),
        starter_priority=0.55,
        default_explanation='Sharpen reaction speed, spin control, and serve placement.',
    ),
    # Hobbies (10)
    LearningAreaCandidate(
        title='Photography',
        category=LearningCategory.HOBBIES,
        keywords=('camera', 'photo', 'composition', 'lighting', 'art'),
        related_titles=('color theory', 'digital illustration', 'video editing'),
        starter_priority=0.66,
        default_explanation='Learn composition, exposure, and visual storytelling.',
    ),
    LearningAreaCandidate(
        title='Chess Strategy',
        category=LearningCategory.HOBBIES,
        keywords=('chess', 'strategy', 'logic', 'puzzle', 'board game'),
        related_titles=('critical thinking', 'statistics'),
        starter_priority=0.62,
        default_explanation='Sharpen tactical calculation, openings, and endgame planning.',
    ),
    LearningAreaCandidate(
        title='Cooking Fundamentals',
        category=LearningCategory.HOBBIES,
        keywords=('cooking', 'recipes', 'knife skills', 'kitchen', 'food'),
        related_titles=('baking & pastry', 'nutrition & wellness'),
        starter_priority=0.65,
        default_explanation='Master knife skills, flavor balancing, and everyday cooking techniques.',
    ),
    LearningAreaCandidate(
        title='Baking & Pastry',
        category=LearningCategory.HOBBIES,
        keywords=('baking', 'bread', 'pastry', 'desserts', 'cooking'),
        related_titles=('cooking fundamentals', 'food photography'),
        starter_priority=0.58,
        default_explanation='Understand dough hydration, fermentation, and precise baking ratios.',
    ),
    LearningAreaCandidate(
        title='Gardening',
        category=LearningCategory.HOBBIES,
        keywords=('plants', 'soil', 'botany', 'herbs', 'outdoors'),
        related_titles=('biology', 'cooking fundamentals'),
        starter_priority=0.57,
        default_explanation='Grow herbs, vegetables, and houseplants with healthy soil care.',
    ),
    LearningAreaCandidate(
        title='Video Editing',
        category=LearningCategory.HOBBIES,
        keywords=('video', 'editing', 'storytelling', 'cuts', 'youtube', 'media'),
        related_titles=('photography', 'music production', 'color theory'),
        starter_priority=0.61,
        default_explanation='Tell visual stories with pacing, transitions, and clean audio.',
    ),
    LearningAreaCandidate(
        title='Origami & Paper Craft',
        category=LearningCategory.HOBBIES,
        keywords=('origami', 'paper', 'craft', 'geometry', 'patience'),
        related_titles=('drawing', 'mindfulness & focus'),
        starter_priority=0.53,
        default_explanation='Create intricate geometric and sculptural forms from folded paper.',
    ),
    LearningAreaCandidate(
        title='Urban Sketching',
        category=LearningCategory.HOBBIES,
        keywords=('sketching', 'drawing', 'travel', 'ink', 'notebook'),
        related_titles=('drawing', 'watercolor painting', 'photography'),
        starter_priority=0.56,
        default_explanation='Capture everyday scenes, architecture, and travel moments on paper.',
    ),
    LearningAreaCandidate(
        title='Podcasting Basics',
        category=LearningCategory.HOBBIES,
        keywords=('audio', 'speaking', 'recording', 'storytelling', 'media'),
        related_titles=('public speaking', 'music production', 'video editing'),
        starter_priority=0.55,
        default_explanation='Plan episodes, record crisp voice audio, and publish engaging shows.',
    ),
    LearningAreaCandidate(
        title='Woodworking Basics',
        category=LearningCategory.HOBBIES,
        keywords=('wood', 'tools', 'craft', 'building', 'diy'),
        related_titles=('3d modeling basics', 'origami & paper craft'),
        starter_priority=0.54,
        default_explanation='Learn safe hand-tool joinery, measuring, and small furniture builds.',
    ),
    # Professional & Personal Development (10)
    LearningAreaCandidate(
        title='Public Speaking',
        category=LearningCategory.PROFESSIONAL,
        keywords=('english', 'speaking', 'presentation', 'confidence', 'career'),
        related_titles=('english', 'business communication', 'project management'),
        starter_priority=0.73,
        default_explanation='Deliver clear, engaging presentations with confidence.',
    ),
    LearningAreaCandidate(
        title='Project Management',
        category=LearningCategory.PROFESSIONAL,
        keywords=('leadership', 'planning', 'career', 'productivity', 'agile'),
        related_titles=('time management', 'business communication', 'leadership skills'),
        starter_priority=0.61,
        default_explanation='Plan milestones, manage scope, and lead projects effectively.',
    ),
    LearningAreaCandidate(
        title='Time Management',
        category=LearningCategory.PROFESSIONAL,
        keywords=('productivity', 'habits', 'focus', 'planning', 'study'),
        related_titles=('project management', 'mindfulness & focus', 'habit building'),
        starter_priority=0.63,
        default_explanation='Build sustainable study routines and prioritize high-impact work.',
    ),
    LearningAreaCandidate(
        title='Leadership Skills',
        category=LearningCategory.PROFESSIONAL,
        keywords=('teamwork', 'management', 'mentoring', 'career', 'communication'),
        related_titles=('project management', 'public speaking', 'negotiation'),
        starter_priority=0.60,
        default_explanation='Inspire teams, delegate clearly, and navigate tough conversations.',
    ),
    LearningAreaCandidate(
        title='Personal Finance',
        category=LearningCategory.PROFESSIONAL,
        keywords=('budgeting', 'investing', 'saving', 'money', 'career'),
        related_titles=('economics', 'statistics', 'time management'),
        starter_priority=0.66,
        default_explanation='Manage budgets, emergency savings, and long-term financial planning.',
    ),
    LearningAreaCandidate(
        title='Interview Preparation',
        category=LearningCategory.PROFESSIONAL,
        keywords=('career', 'resume', 'behavioral', 'coding', 'communication'),
        related_titles=('public speaking', 'business communication', 'python'),
        starter_priority=0.64,
        default_explanation='Structure clear answers, portfolio stories, and technical explanations.',
    ),
    LearningAreaCandidate(
        title='Negotiation',
        category=LearningCategory.PROFESSIONAL,
        keywords=('communication', 'persuasion', 'career', 'salary', 'business'),
        related_titles=('business communication', 'leadership skills', 'psychology'),
        starter_priority=0.58,
        default_explanation='Prepare win-win agreements and advocate effectively in discussions.',
    ),
    LearningAreaCandidate(
        title='Speed Reading & Note-Taking',
        category=LearningCategory.PROFESSIONAL,
        keywords=('study', 'notes', 'memory', 'reading', 'learning'),
        related_titles=('time management', 'memory techniques', 'critical thinking'),
        starter_priority=0.59,
        default_explanation='Retain more from textbooks and lectures using structured note systems.',
    ),
    LearningAreaCandidate(
        title='Networking & Career Growth',
        category=LearningCategory.PROFESSIONAL,
        keywords=('career', 'linkedin', 'mentorship', 'communication', 'portfolio'),
        related_titles=('interview preparation', 'public speaking', 'business communication'),
        starter_priority=0.57,
        default_explanation='Build authentic professional relationships and showcase your work.',
    ),
    LearningAreaCandidate(
        title='Product Thinking',
        category=LearningCategory.PROFESSIONAL,
        keywords=('product', 'users', 'strategy', 'design', 'metrics'),
        related_titles=('ui design fundamentals', 'project management', 'data analysis'),
        starter_priority=0.60,
        default_explanation='Identify user problems, prioritize features, and measure outcomes.',
    ),
    # Other (10)
    LearningAreaCandidate(
        title='Critical Thinking',
        category=LearningCategory.OTHER,
        keywords=('logic', 'reasoning', 'problem solving', 'decision'),
        related_titles=('chess strategy', 'statistics', 'psychology'),
        starter_priority=0.57,
        default_explanation='Analyze arguments, spot biases, and make stronger decisions.',
    ),
    LearningAreaCandidate(
        title='Mindfulness & Focus',
        category=LearningCategory.OTHER,
        keywords=('focus', 'meditation', 'calm', 'habits', 'wellness'),
        related_titles=('yoga & mobility', 'time management', 'habit building'),
        starter_priority=0.56,
        default_explanation='Train sustained attention and reduce study burnout.',
    ),
    LearningAreaCandidate(
        title='Memory Techniques',
        category=LearningCategory.OTHER,
        keywords=('memory', 'mnemonics', 'spaced repetition', 'study', 'recall'),
        related_titles=('speed reading & note-taking', 'spanish', 'japanese'),
        starter_priority=0.58,
        default_explanation='Use spaced repetition and memory palaces to retain new knowledge.',
    ),
    LearningAreaCandidate(
        title='Habit Building',
        category=LearningCategory.OTHER,
        keywords=('habits', 'consistency', 'routines', 'goals', 'psychology'),
        related_titles=('time management', 'mindfulness & focus', 'strength training'),
        starter_priority=0.60,
        default_explanation='Design small daily cues and routines that stick long term.',
    ),
    LearningAreaCandidate(
        title='Nutrition & Wellness',
        category=LearningCategory.OTHER,
        keywords=('nutrition', 'health', 'diet', 'energy', 'sleep'),
        related_titles=('cooking fundamentals', 'strength training', 'biology'),
        starter_priority=0.59,
        default_explanation='Understand balanced nutrition, hydration, and daily energy habits.',
    ),
    LearningAreaCandidate(
        title='Journaling & Reflection',
        category=LearningCategory.OTHER,
        keywords=('journaling', 'writing', 'reflection', 'clarity', 'mindfulness'),
        related_titles=('creative writing', 'mindfulness & focus', 'habit building'),
        starter_priority=0.54,
        default_explanation='Use daily written reflection to track goals and clarify thinking.',
    ),
    LearningAreaCandidate(
        title='Digital Privacy & Security',
        category=LearningCategory.OTHER,
        keywords=('security', 'privacy', 'passwords', 'internet', 'safety'),
        related_titles=('linux fundamentals', 'web development'),
        starter_priority=0.57,
        default_explanation='Protect accounts, data, and online privacy with practical habits.',
    ),
    LearningAreaCandidate(
        title='First Aid Basics',
        category=LearningCategory.OTHER,
        keywords=('safety', 'health', 'emergency', 'cpr', 'practical'),
        related_titles=('biology', 'nutrition & wellness'),
        starter_priority=0.55,
        default_explanation='Learn essential emergency response and everyday first-aid skills.',
    ),
    LearningAreaCandidate(
        title='Logic Puzzles',
        category=LearningCategory.OTHER,
        keywords=('puzzles', 'logic', 'deduction', 'math', 'reasoning'),
        related_titles=('critical thinking', 'chess strategy', 'linear algebra'),
        starter_priority=0.53,
        default_explanation='Exercise deductive reasoning with structured logic challenges.',
    ),
    LearningAreaCandidate(
        title='Environmental Sustainability',
        category=LearningCategory.OTHER,
        keywords=('climate', 'sustainability', 'ecology', 'energy', 'habits'),
        related_titles=('biology', 'gardening', 'economics'),
        starter_priority=0.54,
        default_explanation='Explore practical sustainability concepts and everyday eco-habits.',
    ),
)


def clear_semantic_cache() -> None:
    """Reset cached Sentence Transformer model and candidate embeddings."""
    global _cached_model_name
    global _cached_model
    global _cached_embeddings_model_name
    global _cached_candidate_embeddings

    with _model_lock:
        _cached_model_name = None
        _cached_model = None
        _cached_embeddings_model_name = None
        _cached_candidate_embeddings = None


def _build_candidate_text(candidate: LearningAreaCandidate) -> str:
    return (
        f'{candidate.title}. '
        f'Category: {candidate.category}. '
        f'{candidate.default_explanation} '
        f"Keywords: {', '.join(candidate.keywords)}. "
        f"Related areas: {', '.join(candidate.related_titles)}."
    )


def _build_user_profile_text(
    interests: list[str],
    learning_items: list[LearningItem],
    completions_by_item: dict[int, int],
) -> str:
    parts: list[str] = []

    clean_interests = [item.strip() for item in interests if isinstance(item, str) and item.strip()]
    if clean_interests:
        parts.append(f"Student interests: {', '.join(clean_interests)}.")

    item_descriptions: list[str] = []
    for item in learning_items:
        topic_snippets: list[str] = []
        for topic in item.topics.all():
            if topic.description and topic.description.strip():
                topic_snippets.append(f'{topic.title} ({topic.description.strip()})')
            else:
                topic_snippets.append(topic.title)

        activity_count = completions_by_item.get(item.id, 0)
        activity_note = (
            f' [active completions: {activity_count}]' if activity_count > 0 else ''
        )
        desc_note = f': {item.description.strip()}' if item.description and item.description.strip() else ''
        topics_note = f" Topics: {', '.join(topic_snippets)}." if topic_snippets else ''
        item_descriptions.append(
            f'{item.title} ({item.category}){desc_note}{activity_note}.{topics_note}'
        )

    if item_descriptions:
        parts.append('Current learning areas: ' + ' '.join(item_descriptions))

    return ' '.join(parts).strip()


def _get_sentence_transformer(model_name: str) -> Any | None:
    """Lazily load and cache the SentenceTransformer model."""
    global _cached_model_name
    global _cached_model

    if not getattr(settings, 'SEMANTIC_RECOMMENDATIONS_ENABLED', True):
        return None

    with _model_lock:
        if _cached_model is not None and _cached_model_name == model_name:
            return _cached_model

        try:
            from sentence_transformers import SentenceTransformer

            model = SentenceTransformer(model_name)
        except Exception as exc:
            logger.warning(
                'Semantic recommendation model unavailable (%s): %s',
                model_name,
                exc,
            )
            return None

        _cached_model = model
        _cached_model_name = model_name
        return _cached_model


def _get_candidate_embeddings(model: Any, model_name: str) -> Any | None:
    """Compute and cache embeddings for all curated learning-area candidates."""
    global _cached_embeddings_model_name
    global _cached_candidate_embeddings

    with _model_lock:
        if (
            _cached_candidate_embeddings is not None
            and _cached_embeddings_model_name == model_name
        ):
            return _cached_candidate_embeddings

        try:
            texts = [_build_candidate_text(candidate) for candidate in CURATED_CATALOGUE]
            embeddings = model.encode(texts)
        except Exception as exc:
            logger.warning(
                'Failed to encode recommendation catalogue (%s): %s',
                model_name,
                exc,
            )
            return None

        _cached_candidate_embeddings = embeddings
        _cached_embeddings_model_name = model_name
        return _cached_candidate_embeddings


def _compute_semantic_scores(profile_text: str) -> dict[str, float]:
    """Return normalized [0.0, 1.0] cosine similarity per candidate title."""
    if not profile_text:
        return {}

    if not getattr(settings, 'SEMANTIC_RECOMMENDATIONS_ENABLED', True):
        return {}

    model_name = getattr(
        settings,
        'SENTENCE_TRANSFORMER_MODEL',
        'sentence-transformers/all-MiniLM-L6-v2',
    )

    try:
        from sklearn.metrics.pairwise import cosine_similarity

        model = _get_sentence_transformer(model_name)
        if model is None:
            return {}

        candidate_embeddings = _get_candidate_embeddings(model, model_name)
        if candidate_embeddings is None:
            return {}

        user_embedding = model.encode([profile_text])
        similarities = cosine_similarity(user_embedding, candidate_embeddings)[0]

        scores: dict[str, float] = {}
        for candidate, raw_sim in zip(CURATED_CATALOGUE, similarities):
            normalized = max(0.0, min(1.0, float(raw_sim)))
            scores[candidate.title] = round(normalized, 4)
        return scores
    except Exception as exc:
        logger.warning('Semantic similarity scoring failed; using rule fallback: %s', exc)
        return {}


def _score_candidate_rules(
    candidate: LearningAreaCandidate,
    interests: list[str],
    learning_items: list[LearningItem],
    completions_by_item: dict[int, int],
) -> tuple[float, list[str]]:
    score = 0.0
    reasons: list[str] = []

    lower_interests = [
        item.strip().lower()
        for item in interests
        if isinstance(item, str) and item.strip()
    ]
    candidate_title_lower = candidate.title.lower()

    # 1. Score against user's existing learning items + completion activity
    best_item_reason = None
    best_item_boost = 0.0
    for item in learning_items:
        item_title_lower = item.title.strip().lower()
        activity_count = completions_by_item.get(item.id, 0)
        activity_bonus = min(activity_count * 0.04, 0.12)

        boost = 0.0
        if item_title_lower in candidate.related_titles:
            boost = 0.72 + activity_bonus
        elif any(
            kw in item_title_lower or item_title_lower in kw
            for kw in candidate.keywords
        ):
            boost = 0.62 + activity_bonus
        elif item.category == candidate.category:
            boost = 0.52 + (activity_bonus * 0.5)

        if boost > best_item_boost:
            best_item_boost = boost
            if activity_count > 0:
                best_item_reason = (
                    f'Suggested based on your active progress in {item.title}.'
                )
            else:
                best_item_reason = f'Complements your {item.title} learning area.'

    if best_item_boost > 0:
        score += best_item_boost
        if best_item_reason:
            reasons.append(best_item_reason)

    # 2. Score against UserProfile.interests
    matched_interest = None
    for interest in lower_interests:
        if (
            interest == candidate_title_lower
            or interest in candidate.related_titles
            or any(kw in interest or interest in kw for kw in candidate.keywords)
        ):
            matched_interest = interest
            score += 0.60
            break

    if matched_interest:
        reasons.append(f'Matches your stated interest in {matched_interest}.')

    return score, reasons


def _score_candidate(
    candidate: LearningAreaCandidate,
    interests: list[str],
    learning_items: list[LearningItem],
    completions_by_item: dict[int, int],
    semantic_scores: dict[str, float] | None = None,
) -> tuple[float, str]:
    rule_score, reasons = _score_candidate_rules(
        candidate=candidate,
        interests=interests,
        learning_items=learning_items,
        completions_by_item=completions_by_item,
    )
    semantic_sim = (
        semantic_scores.get(candidate.title, 0.0) if semantic_scores else 0.0
    )

    if rule_score > 0.0:
        if semantic_scores:
            combined = 0.75 * min(rule_score, 1.0) + 0.25 * semantic_sim + 0.15
            if semantic_sim >= 0.35:
                reasons.append('Semantically aligned with your learning profile.')
        else:
            combined = rule_score
    elif semantic_sim >= 0.20:
        combined = 0.40 + 0.30 * semantic_sim
        reasons.append(
            f'Semantically aligned with your learning profile. {candidate.default_explanation}'
        )
    else:
        combined = candidate.starter_priority * 0.5
        reasons.append(candidate.default_explanation)

    clamped_score = round(min(max(combined, 0.0), 1.0), 4)
    explanation = ' '.join(reasons)
    return clamped_score, explanation


def generate_recommendations_for_user(user, limit: int = 5) -> list[Recommendation]:
    """
    Generate and persist personalized learning-area recommendations for a user.

    Combines semantic similarity (Sentence Transformers + Scikit-learn) with
    rule-based personalization and falls back gracefully if semantic scoring is
    disabled or unavailable. Excludes titles already in the user's LearningItems
    or existing Recommendations (regardless of status, case-insensitively).
    """
    learning_items = list(
        LearningItem.objects.filter(owner=user).prefetch_related('topics')
    )
    existing_learning_titles = {
        item.title.strip().lower() for item in learning_items
    }
    existing_rec_titles = {
        title.strip().lower()
        for title in Recommendation.objects.filter(user=user).values_list(
            'recommended_title',
            flat=True,
        )
    }
    excluded_titles = existing_learning_titles | existing_rec_titles

    profile = UserProfile.objects.filter(user=user).first()
    interests = (
        profile.interests if profile and isinstance(profile.interests, list) else []
    )

    completions_qs = (
        TopicCompletion.objects.filter(user=user)
        .values('topic__learning_item_id')
        .annotate(total=Count('id'))
    )
    completions_by_item = {
        row['topic__learning_item_id']: row['total'] for row in completions_qs
    }

    profile_text = _build_user_profile_text(
        interests=interests,
        learning_items=learning_items,
        completions_by_item=completions_by_item,
    )
    semantic_scores = _compute_semantic_scores(profile_text)

    scored: list[tuple[float, str, LearningAreaCandidate, str]] = []
    for candidate in CURATED_CATALOGUE:
        if candidate.title.lower() in excluded_titles:
            continue
        score, explanation = _score_candidate(
            candidate=candidate,
            interests=interests,
            learning_items=learning_items,
            completions_by_item=completions_by_item,
            semantic_scores=semantic_scores,
        )
        scored.append((score, candidate.title.lower(), candidate, explanation))

    scored.sort(key=lambda row: (-row[0], row[1]))

    # For cold-start users (no interests and no learning items), promote category diversity first
    is_cold_start = not interests and not learning_items
    if is_cold_start:
        selected: list[tuple[float, str, LearningAreaCandidate, str]] = []
        seen_categories: set[str] = set()
        remaining: list[tuple[float, str, LearningAreaCandidate, str]] = []
        for entry in scored:
            if entry[2].category not in seen_categories:
                selected.append(entry)
                seen_categories.add(entry[2].category)
            else:
                remaining.append(entry)
        ordered_candidates = (selected + remaining)[:limit]
    else:
        ordered_candidates = scored[:limit]

    created_recommendations: list[Recommendation] = []
    for score, _, candidate, explanation in ordered_candidates:
        try:
            with transaction.atomic():
                rec = Recommendation.objects.create(
                    user=user,
                    recommended_title=candidate.title,
                    category=candidate.category,
                    explanation=explanation,
                    relevance_score=score,
                )
                created_recommendations.append(rec)
        except IntegrityError:
            # Skip safely if a concurrent request created the same recommendation
            continue

    return created_recommendations
