"""Check release completeness and local Markdown links without network access."""
import argparse
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit


REQUIRED = (
    'README.md', 'server.py', 'index.html', 'styles.css', 'app.js',
    'analytics.js', 'strategy.js', 'sw.js', 'manifest.webmanifest',
    'icon-192.webp', 'icon-512.webp', 'start.command', '.env.example',
    '.gitignore', '.github/workflows/tests.yml',
    'vendor/lightweight-charts.js', 'vendor/LICENSE-lightweight-charts.txt',
    'vendor/NOTICE-lightweight-charts.txt', 'vendor/THIRD_PARTY.md',
    'tests/analytics.test.js', 'tests/strategy.test.js', 'tests/test_server.py',
    'tests/browser_smoke.py', 'docs/STRATEGY.md', 'docs/QUICKSTART.md',
    'docs/CASE_STUDY.md', 'docs/DEMO_SCRIPT.md', 'docs/VALIDATION.md',
    'docs/PROCESS_MANAGEMENT.md', 'docs/Candrix_Project_Overview.pdf',
    'docs/screenshots/candrix-desktop.png', 'docs/screenshots/candrix-mobile.png',
)


def problems(root):
    errors = [f'Missing required file: {name}' for name in REQUIRED
              if not (root / name).is_file()]
    for source in [root / 'README.md', *sorted((root / 'docs').rglob('*.md'))]:
        if not source.is_file():
            continue
        for target in re.findall(r'!?\[[^\]]*\]\(([^)]+)\)', source.read_text(encoding='utf-8')):
            parts = urlsplit(target.strip('<>'))
            if parts.scheme or parts.netloc or not parts.path:
                continue
            resolved = (source.parent / unquote(parts.path)).resolve()
            if not resolved.is_relative_to(root):
                errors.append(f'Link outside repository: {source.relative_to(root)} -> {target}')
            elif not resolved.exists():
                errors.append(f'Broken local link: {source.relative_to(root)} -> {target}')
    if (root / '.github/workflows/deno.yml').exists():
        errors.append('Unexpected Deno template: use .github/workflows/tests.yml for Python/Node tests.')
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    root = parser.parse_args().root.resolve()
    errors = problems(root)
    if errors:
        for error in errors:
            print(f'FAIL: {error}')
        return 1
    print(f'PASS: {len(REQUIRED)} required files and local Markdown links are present.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
