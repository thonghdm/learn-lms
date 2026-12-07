---
name: docx-visual-spec
description: Extract text and embedded images from Word (.docx) specifications or inspect UI screenshots, audit the real codebase, and produce a strictly grounded implementation plan. Use when a user provides a .docx spec, product manual, or design screenshots and asks to analyze, plan, or build features from them.
---

# Docx & Visual Spec to Implementation Plan

Follow these steps in order whenever requirements live in a `.docx` file or image mockups.

## Step 1 — Extract text and embedded images from `.docx`

A `.docx` file is a ZIP archive containing `word/document.xml` (text/tables) and `word/media/*` (embedded screenshots/diagrams). Extract both into a temporary directory (never commit extracted temp files to the repo).

On Windows PowerShell:

```powershell
$docx = '<path-to-file.docx>'
$out  = '<temp-output-dir>'
New-Item -ItemType Directory -Force -Path "$out\media" | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($docx)
try {
  $entry = $zip.GetEntry('word/document.xml')
  $sr = New-Object System.IO.StreamReader($entry.Open())
  $xml = [xml]$sr.ReadToEnd()
  $sr.Close()
  $ns = New-Object System.Xml.XmlNamespaceManager($xml.NameTable)
  $ns.AddNamespace('w', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main')
  $paras = $xml.SelectNodes('//w:p', $ns) | ForEach-Object {
    ($_.SelectNodes('.//w:t', $ns) | ForEach-Object { $_.InnerText }) -join ''
  } | Where-Object { $_.Trim() -ne '' }
  $paras -join "`n" | Out-File -Encoding utf8 "$out\document.txt"

  foreach ($e in $zip.Entries) {
    if ($e.FullName -like 'word/media/*') {
      $dest = Join-Path "$out\media" ([System.IO.Path]::GetFileName($e.FullName))
      [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $dest, $true)
    }
  }
} finally {
  $zip.Dispose()
}
```

**Completion criterion:** Full text is saved to `document.txt` and every image in `word/media/` is extracted and listed.

## Step 2 — Read the specification and inspect relevant visuals

1. Read the complete relevant sections of `document.txt` (do not rely on skimming only the first chunk).
2. Identify figure captions (e.g., `Hình 5.3`, `圖 5.3`) corresponding to the requested module and inspect the matching extracted images in `media/` (or user-provided screenshots) directly using the file/image reader.
3. Record concrete UI structure, states, filters, fields, permissions, and bilingual terminology (`vi` / `zh-TW` when present).

**Completion criterion:** Every requirement in the requested scope is traced to a specific line of text or inspected image.

## Step 3 — Audit the live codebase & produce Gap Analysis

Inspect the actual repository files touching the requested module:
- Database schema & migrations (`prisma/schema.prisma`, `migrations/`)
- Backend controllers, services, DTOs, guards, and interceptors
- Frontend pages, components, shared UI primitives, API clients, and TypeScript types

Classify every requirement into 4 buckets:
1. **Exists & reusable** (exact file paths)
2. **Exists but broken / needs refactor** (exact bugs, field mismatches, interceptor filters)
3. **Missing & in-scope** (exact schema/API/UI additions needed)
4. **Out of scope** (explicitly deferred to future phases)

**Completion criterion:** Zero unverified assumptions; every referenced file, model field, endpoint, and guard has been read directly.

## Step 4 — Produce a checkable plan

Structure the plan with:
- Exact schema/migration deltas (preserving existing data and invariants)
- Exact backend endpoints, DTO validations, and authorization rules
- Modular frontend component breakdown and i18n keys
- Concrete verification commands (build, type-check, lint, automated/live API tests)

If the user asked to review or plan first, stop and wait for confirmation before editing code. If they asked to implement directly, execute phase-by-phase and verify every step before reporting completion.
