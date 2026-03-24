from flask import Flask, send_from_directory
from flask_cors import CORS
import os
import sys

# Добавляем текущую директорию в путь imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from api.documents import documents_bp
from api.export import export_bp
from api.import_doc import import_bp
from api.search import search_bp
from api.plagiarism import plagiarism_bp
from api.workspaces import workspaces_bp
from api.autocomplete import autocomplete_bp

# Получаем путь к директориям
# Используем абсолютный путь для надежности
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(BACKEND_DIR)
FRONTEND_DIST = os.path.join(PROJECT_ROOT, 'frontend', 'dist')

# Создаем Flask приложение
app = Flask(__name__)

CORS(app)

# Регистрируем blueprints
app.register_blueprint(documents_bp)
app.register_blueprint(export_bp)
app.register_blueprint(import_bp)
app.register_blueprint(search_bp)
app.register_blueprint(plagiarism_bp)
app.register_blueprint(workspaces_bp)
app.register_blueprint(autocomplete_bp)

# Создаем папку для документов если её нет
DOCUMENTS_DIR = os.path.expanduser('~/Documents/AIEditor')
os.makedirs(DOCUMENTS_DIR, exist_ok=True)

@app.route('/')
def index():
    return send_from_directory(FRONTEND_DIST, 'index.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory(FRONTEND_DIST, path)

@app.route('/assets/<path:filename>')
def assets(filename):
    return send_from_directory(os.path.join(FRONTEND_DIST, 'assets'), filename)

if __name__ == '__main__':
    app.run(debug=False, port=5000)
