import { BadRequestException } from '@nestjs/common';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

export interface ParsedSpreadsheetRow {
  rowNumber: number;
  cells: string[];
}

export const MAX_SPREADSHEET_BYTES = 10 * 1024 * 1024;
const MAX_SPREADSHEET_ROWS = 500;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLettersToIndex(letters: string): number {
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function indexToColumnLetters(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  // Locate End of Central Directory record (PK\x05\x06)
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new BadRequestException('Invalid XLSX archive');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map<string, Buffer>();

  let offset = centralDirOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new BadRequestException('Corrupted XLSX directory');
    }
    const compressionMethod = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > 25 * 1024 * 1024) {
      throw new BadRequestException('XLSX content exceeds maximum allowed size');
    }

    if (
      localHeaderOffset + 30 > buffer.length ||
      buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      throw new BadRequestException('Corrupted XLSX entry');
    }
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = buffer.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      entries.set(name, slice);
    } else if (compressionMethod === 8) {
      entries.set(name, inflateRawSync(slice));
    } else {
      throw new BadRequestException('Unsupported XLSX compression method');
    }
  }
  return entries;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const content = siMatch[1];
    const parts: string[] = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(content)) !== null) {
      parts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(parts.join(''));
  }
  return strings;
}

function resolveFirstSheetPath(entries: Map<string, Buffer>): string {
  const workbookXml = entries.get('xl/workbook.xml')?.toString('utf8');
  const relsXml = entries.get('xl/_rels/workbook.xml.rels')?.toString('utf8');
  if (workbookXml && relsXml) {
    const sheetMatch = /<sheet\b[^>]*r:id="([^"]+)"/i.exec(workbookXml);
    if (sheetMatch) {
      const relId = sheetMatch[1];
      const relRegex = /<Relationship\b[^>]*>/gi;
      let relTag: RegExpExecArray | null;
      while ((relTag = relRegex.exec(relsXml)) !== null) {
        const idMatch = /\bId="([^"]+)"/.exec(relTag[0]);
        const targetMatch = /\bTarget="([^"]+)"/.exec(relTag[0]);
        if (idMatch?.[1] === relId && targetMatch?.[1]) {
          const target = targetMatch[1].replace(/^\/+/, '');
          const normalized = target.startsWith('xl/') ? target : `xl/${target}`;
          if (entries.has(normalized)) return normalized;
        }
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) {
    return 'xl/worksheets/sheet1.xml';
  }
  for (const key of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) return key;
  }
  throw new BadRequestException('No worksheet found in XLSX file');
}

function parseXlsx(buffer: Buffer): ParsedSpreadsheetRow[] {
  const entries = readZipEntries(buffer);
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8');
  const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : [];
  const sheetPath = resolveFirstSheetPath(entries);
  const sheetXml = entries.get(sheetPath)?.toString('utf8');
  if (!sheetXml) {
    throw new BadRequestException('Worksheet data is missing in XLSX file');
  }

  const rows: ParsedSpreadsheetRow[] = [];
  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  let fallbackRow = 0;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    fallbackRow++;
    const attrs = rowMatch[1];
    const rowBody = rowMatch[2];
    const rAttr = /\br="(\d+)"/.exec(attrs);
    const rowNumber = rAttr ? Number.parseInt(rAttr[1], 10) : fallbackRow;

    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    let implicitCol = 0;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const cellAttrs = cellMatch[1];
      const cellBody = cellMatch[2] ?? '';
      const refMatch = /\br="([A-Z]+)\d+"/i.exec(cellAttrs);
      const colIndex = refMatch
        ? columnLettersToIndex(refMatch[1].toUpperCase())
        : implicitCol;
      implicitCol = colIndex + 1;

      const typeMatch = /\bt="([^"]+)"/.exec(cellAttrs);
      const cellType = typeMatch?.[1] ?? 'n';
      let value = '';

      if (cellType === 'inlineStr') {
        const parts: string[] = [];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(cellBody)) !== null) {
          parts.push(decodeXmlEntities(tMatch[1]));
        }
        value = parts.join('');
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(cellBody);
        const raw = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number.parseInt(raw, 10);
          value = Number.isInteger(idx) ? (sharedStrings[idx] ?? '') : '';
        } else if (cellType === 'b') {
          value = raw === '1' ? 'true' : 'false';
        } else {
          value = raw;
        }
      }

      while (cells.length <= colIndex) cells.push('');
      cells[colIndex] = value.trim();
    }

    if (cells.some(Boolean)) {
      rows.push({ rowNumber, cells });
      if (rows.length > MAX_SPREADSHEET_ROWS + 1) {
        throw new BadRequestException(
          `File exceeds maximum of ${MAX_SPREADSHEET_ROWS} rows`,
        );
      }
    }
  }

  return rows;
}

function detectCsvDelimiter(firstLine: string): string {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === ',') commas++;
    else if (!quoted && ch === ';') semicolons++;
  }
  return semicolons > 0 && commas === 0 ? ';' : ',';
}

function parseCsv(input: string): ParsedSpreadsheetRow[] {
  const csv = input.replace(/^\ufeff/, '');
  const firstLine = csv.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectCsvDelimiter(firstLine);

  const rows: ParsedSpreadsheetRow[] = [];
  let cells: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let rowNumber = 1;

  const endField = () => {
    cells.push(field.trim());
    field = '';
    closed = false;
  };
  const endRow = () => {
    endField();
    if (cells.some(Boolean)) {
      rows.push({ rowNumber, cells });
      if (rows.length > MAX_SPREADSHEET_ROWS + 1) {
        throw new BadRequestException(
          `File exceeds maximum of ${MAX_SPREADSHEET_ROWS} rows`,
        );
      }
    }
    cells = [];
  };

  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"' && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      } else {
        field += c;
        if (c === '\n' || (c === '\r' && csv[i + 1] !== '\n')) line++;
      }
    } else if (c === delimiter) {
      endField();
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && csv[i + 1] === '\n') i++;
      endRow();
      rowNumber = ++line;
    } else if (c === '"' && !field && !closed) {
      quoted = true;
    } else if (c === '"' || (closed && !/\s/.test(c))) {
      throw new BadRequestException(`Invalid CSV quoting at row ${line}`);
    } else if (!closed) {
      field += c;
    }
  }
  if (quoted) {
    throw new BadRequestException(`Unclosed CSV quote at row ${rowNumber}`);
  }
  endRow();
  return rows;
}

export function parseSpreadsheetBuffer(
  buffer: Buffer,
  filename: string,
): ParsedSpreadsheetRow[] {
  if (!buffer?.length) {
    throw new BadRequestException('Uploaded file is empty');
  }
  if (buffer.length > MAX_SPREADSHEET_BYTES) {
    throw new BadRequestException('File exceeds 10 MB');
  }
  const lower = filename.toLowerCase();
  const isZip =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  if (lower.endsWith('.xlsx') || isZip) {
    return parseXlsx(buffer);
  }
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      return parseCsv(text);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('Invalid UTF-8 encoding in CSV file');
    }
  }
  throw new BadRequestException('Only CSV and XLSX files are supported');
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files: { name: string; data: Buffer }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const compressed = deflateRawSync(file.data);
    const checksum = crc32(file.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(8, 8); // Deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function buildXlsxBuffer(
  sheetName: string,
  rows: (string | number)[][],
  colWidths?: number[],
): Buffer {
  const safeSheet = escapeXml(sheetName.slice(0, 31) || 'Sheet1');
  const colsXml = colWidths?.length
    ? `<cols>${colWidths
        .map(
          (w, idx) =>
            `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`,
        )
        .join('')}</cols>`
    : '';

  const rowsXml = rows
    .map((cells, rowIdx) => {
      const r = rowIdx + 1;
      const styleAttr = rowIdx === 0 ? ' s="1"' : '';
      const cellsXml = cells
        .map((cell, colIdx) => {
          const ref = `${indexToColumnLetters(colIdx)}${r}`;
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"${styleAttr}><v>${cell}</v></c>`;
          }
          const str = String(cell ?? '');
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r}">${cellsXml}</row>`;
    })
    .join('');

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${safeSheet}" sheetId="1" r:id="rId1"/></sheets>` +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const styles =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F1FA"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>';

  return buildZip([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbook, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRels, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(styles, 'utf8') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet, 'utf8') },
  ]);
}
