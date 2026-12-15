import os
from pathlib import Path
from dotenv import load_dotenv
from django.core.management.utils import get_random_secret_key
import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(os.getenv("TRENDPULSE_ENV_FILE", BASE_DIR / ".env"))
ON_RAILWAY = bool(os.getenv("RAILWAY_ENVIRONMENT_ID"))
HOSTED = ON_RAILWAY or bool(os.getenv("RENDER"))
DEBUG = not HOSTED and os.getenv("DEBUG", "true").lower() in {"true", "1"}
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    if not DEBUG:
        raise RuntimeError("Set SECRET_KEY before starting in production.")
    secret_file = BASE_DIR / ".local-secret"
    try:
        with secret_file.open("x") as writer:
            writer.write(get_random_secret_key())
    except FileExistsError:
        pass
    SECRET_KEY = secret_file.read_text()
ALLOWED_HOSTS = os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]").split(",")
if ON_RAILWAY:
    ALLOWED_HOSTS.append("healthcheck.railway.app")
    if os.getenv("RAILWAY_PUBLIC_DOMAIN"):
        ALLOWED_HOSTS.append(os.environ["RAILWAY_PUBLIC_DOMAIN"])

INSTALLED_APPS = ["django.contrib.admin", "django.contrib.auth", "django.contrib.contenttypes",
                  "django.contrib.sessions", "django.contrib.messages", "django.contrib.staticfiles",
                  "rest_framework", "corsheaders", "api", "dashboard", "accounts"]
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware","whitenoise.middleware.WhiteNoiseMiddleware","corsheaders.middleware.CorsMiddleware",
              "django.contrib.sessions.middleware.SessionMiddleware","django.middleware.common.CommonMiddleware",
              "django.middleware.csrf.CsrfViewMiddleware","django.contrib.auth.middleware.AuthenticationMiddleware",
              "django.contrib.messages.middleware.MessageMiddleware","django.middleware.clickjacking.XFrameOptionsMiddleware"]
ROOT_URLCONF = "trendpulse.urls"
TEMPLATES = [{"BACKEND":"django.template.backends.django.DjangoTemplates","APP_DIRS":True,
              "OPTIONS":{"context_processors":["django.template.context_processors.request",
              "django.contrib.auth.context_processors.auth","django.contrib.messages.context_processors.messages"]}}]
WSGI_APPLICATION = "trendpulse.wsgi.application"
DATABASES = {"default":{"ENGINE":"django.db.backends.sqlite3","NAME": BASE_DIR / "local.sqlite3"}}
if HOSTED and (not os.getenv("DATABASE_URL") or os.getenv("TRENDPULSE_SQLITE")):
    raise RuntimeError("Hosted deployments require DATABASE_URL and PostgreSQL.")
if os.getenv("DATABASE_URL") and not os.getenv("TRENDPULSE_SQLITE"):
    DATABASES["default"] = dj_database_url.parse(
        os.environ["DATABASE_URL"], conn_max_age=60, conn_health_checks=True, ssl_require=not DEBUG
    )
    if HOSTED and DATABASES["default"]["ENGINE"] != "django.db.backends.postgresql":
        raise RuntimeError("Use a PostgreSQL connection URL for hosted deployments.")
elif os.getenv("DB_NAME") and not os.getenv("TRENDPULSE_SQLITE"):
    DATABASES["default"] = {"ENGINE":"django.db.backends.postgresql",
        **{key:os.getenv("DB_"+key,"") for key in ("NAME","USER","PASSWORD","HOST","PORT")}}
AUTH_PASSWORD_VALIDATORS = [{"NAME":"django.contrib.auth.password_validation."+name} for name in
    ("UserAttributeSimilarityValidator","MinimumLengthValidator","CommonPasswordValidator","NumericPasswordValidator")]
USE_TZ = True
TIME_ZONE = "Asia/Kolkata"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
if not DEBUG:
    STORAGES["staticfiles"]["BACKEND"] = "whitenoise.storage.CompressedManifestStaticFilesStorage"
    SECURE_REDIRECT_EXEMPT = [r"^health/$"]
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_SSL_REDIRECT = True
    SECURE_HSTS_SECONDS = int(os.getenv("SECURE_HSTS_SECONDS", "300"))
    if os.getenv("TRENDPULSE_TRUST_PROXY") == "1":
        SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
LOGIN_URL = "/account/login/"
LOGIN_REDIRECT_URL = "/"
LOGOUT_REDIRECT_URL = "/"
REST_FRAMEWORK = {"DEFAULT_PAGINATION_CLASS":"rest_framework.pagination.PageNumberPagination","PAGE_SIZE":100,
                  "DEFAULT_PERMISSION_CLASSES":["rest_framework.permissions.IsAuthenticatedOrReadOnly"]}
CORS_ALLOWED_ORIGINS = ["http://localhost:3000","http://127.0.0.1:8000"]

