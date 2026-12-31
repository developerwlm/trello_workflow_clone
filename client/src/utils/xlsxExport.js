import { getChecklistProgress, getDueStatus, LABEL_COLOR_MAP } from './cardHelpers';

const textEncoder = new TextEncoder();

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function createZipStoreArchive(files) {
  const { dosTime, dosDate } = getDosDateTime();
  const prepared = files.map((file) => {
    const nameBytes = textEncoder.encode(file.name);
    const data = file.data instanceof Uint8Array ? file.data : textEncoder.encode(String(file.data));
    return {
      nameBytes,
      data,
      crc: crc32(data),
    };
  });

  let localTotal = 0;
  let centralTotal = 0;
  for (const entry of prepared) {
    localTotal += 30 + entry.nameBytes.length + entry.data.length;
    centralTotal += 46 + entry.nameBytes.length;
  }

  const output = new Uint8Array(localTotal + centralTotal + 22);
  const view = new DataView(output.buffer);
  const localOffsets = [];
  let pos = 0;

  for (const entry of prepared) {
    localOffsets.push(pos);
    view.setUint32(pos, 0x04034b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 0x0800, true);
    view.setUint16(pos + 8, 0, true);
    view.setUint16(pos + 10, dosTime, true);
    view.setUint16(pos + 12, dosDate, true);
    view.setUint32(pos + 14, entry.crc, true);
    view.setUint32(pos + 18, entry.data.length, true);
    view.setUint32(pos + 22, entry.data.length, true);
    view.setUint16(pos + 26, entry.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    pos += 30;
    output.set(entry.nameBytes, pos);
    pos += entry.nameBytes.length;
    output.set(entry.data, pos);
    pos += entry.data.length;
  }

  const centralStart = pos;
  for (let i = 0; i < prepared.length; i += 1) {
    const entry = prepared[i];
    view.setUint32(pos, 0x02014b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 20, true);
    view.setUint16(pos + 8, 0x0800, true);
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, dosTime, true);
    view.setUint16(pos + 14, dosDate, true);
    view.setUint32(pos + 16, entry.crc, true);
    view.setUint32(pos + 20, entry.data.length, true);
    view.setUint32(pos + 24, entry.data.length, true);
    view.setUint16(pos + 28, entry.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, 0, true);
    view.setUint32(pos + 42, localOffsets[i], true);
    pos += 46;
    output.set(entry.nameBytes, pos);
    pos += entry.nameBytes.length;
  }

  const centralSize = pos - centralStart;
  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, prepared.length, true);
  view.setUint16(pos + 10, prepared.length, true);
  view.setUint32(pos + 12, centralSize, true);
  view.setUint32(pos + 16, centralStart, true);
  view.setUint16(pos + 20, 0, true);

  return output;
}

function sanitizeXmlString(raw) {
  let str = String(raw);
  if (typeof str.toWellFormed === 'function') {
    str = str.toWellFormed();
  }
  str = str
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  if (str.length > 32767) {
    str = `${str.slice(0, 32764)}...`;
  }
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toColumnLetter(index) {
  let n = index + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function sanitizeSheetNames(sheets) {
  const usedLower = new Set();
  return sheets.map((sheet, idx) => {
    let base = String(sheet.name || `Sheet ${idx + 1}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/^'+|'+$/g, '')
      .trim();
    if (!base) base = `Sheet ${idx + 1}`;
    let candidate = base.slice(0, 31).trim() || `Sheet ${idx + 1}`;
    let suffix = 2;
    while (usedLower.has(candidate.toLowerCase())) {
      const tag = ` (${suffix})`;
      suffix += 1;
      candidate = `${base.slice(0, Math.max(1, 31 - tag.length)).trim()}${tag}`;
    }
    usedLower.add(candidate.toLowerCase());
    return candidate;
  });
}

function formatCellValue(value) {
  if (value === null || value === undefined || value === '') {
    return { kind: 'empty', text: '' };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { kind: 'number', value, text: String(value) };
  }
  if (typeof value === 'boolean') {
    return { kind: 'string', text: value ? 'Yes' : 'No' };
  }
  return { kind: 'string', text: String(value) };
}

function buildWorksheetXml({ headers = [], rows = [] }, isSelectedSheet = false) {
  const colCount = Math.max(
    1,
    headers.length,
    ...rows.map((r) => (Array.isArray(r) ? r.length : 0))
  );
  const allRows = [headers, ...rows];
  const colWidths = new Array(colCount).fill(12);

  const rowXmlParts = [];
  for (let rIdx = 0; rIdx < allRows.length; rIdx += 1) {
    const row = Array.isArray(allRows[rIdx]) ? allRows[rIdx] : [];
    const excelRow = rIdx + 1;
    const styleId = rIdx === 0 ? 1 : 0;
    const cellParts = [];

    for (let cIdx = 0; cIdx < colCount; cIdx += 1) {
      const colRef = `${toColumnLetter(cIdx)}${excelRow}`;
      const formatted = formatCellValue(row[cIdx]);

      if (formatted.text) {
        const longestLine = formatted.text
          .split(/\r?\n/)
          .reduce((max, line) => Math.max(max, line.length), 0);
        colWidths[cIdx] = Math.min(50, Math.max(colWidths[cIdx], longestLine + 3));
      }

      if (formatted.kind === 'number') {
        cellParts.push(`<c r="${colRef}" s="${styleId}"><v>${formatted.value}</v></c>`);
      } else if (formatted.kind === 'empty') {
        cellParts.push(`<c r="${colRef}" s="${styleId}"/>`);
      } else {
        cellParts.push(
          `<c r="${colRef}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${sanitizeXmlString(
            formatted.text
          )}</t></is></c>`
        );
      }
    }

    rowXmlParts.push(`<row r="${excelRow}">${cellParts.join('')}</row>`);
  }

  const lastCol = toColumnLetter(colCount - 1);
  const dimensionRef = `A1:${lastCol}${allRows.length}`;
  const colsXml = colWidths
    .map(
      (width, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`
    )
    .join('');

  const tabAttr = isSelectedSheet ? ' tabSelected="1"' : '';

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<dimension ref="${dimensionRef}"/>`,
    `<sheetViews><sheetView${tabAttr} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`,
    '<sheetFormatPr defaultRowHeight="18"/>',
    `<cols>${colsXml}</cols>`,
    `<sheetData>${rowXmlParts.join('')}</sheetData>`,
    `<autoFilter ref="${dimensionRef}"/>`,
    '</worksheet>',
  ].join('');
}

function buildStylesXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<fonts count="2">',
    '<font><sz val="11"/><name val="Calibri"/><color rgb="FF172B4D"/></font>',
    '<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>',
    '</fonts>',
    '<fills count="3">',
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0C66E4"/><bgColor indexed="64"/></patternFill></fill>',
    '</fills>',
    '<borders count="2">',
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    '<border><left style="thin"><color rgb="FFDFE1E6"/></left><right style="thin"><color rgb="FFDFE1E6"/></right><top style="thin"><color rgb="FFDFE1E6"/></top><bottom style="thin"><color rgb="FFDFE1E6"/></bottom><diagonal/></border>',
    '</borders>',
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '<cellXfs count="2">',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>',
    '</cellXfs>',
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
    '</styleSheet>',
  ].join('');
}

export function buildXlsxBlob(sheets) {
  const safeSheets = Array.isArray(sheets) && sheets.length > 0 ? sheets : [{ name: 'Data', headers: ['Empty'], rows: [] }];
  const sheetNames = sanitizeSheetNames(safeSheets);

  const contentTypesOverrides = safeSheets
    .map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    contentTypesOverrides,
    '</Types>',
  ].join('');

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    '</Relationships>',
  ].join('');

  const workbookSheetsXml = sheetNames
    .map(
      (name, idx) =>
        `<sheet name="${sanitizeXmlString(name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('');

  const workbookXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheets>${workbookSheetsXml}</sheets>`,
    '</workbook>',
  ].join('');

  const workbookRelsParts = safeSheets.map(
    (_, idx) =>
      `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
  );
  workbookRelsParts.push(
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
  );

  const workbookRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    workbookRelsParts.join(''),
    '</Relationships>',
  ].join('');

  const files = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: buildStylesXml() },
    ...safeSheets.map((sheet, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      data: buildWorksheetXml(sheet, idx === 0),
    })),
  ];

  const archiveBytes = createZipStoreArchive(files);
  return new Blob([archiveBytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function formatIsoTimestamp(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

function formatLabelsText(labels) {
  if (!Array.isArray(labels) || labels.length === 0) return '';
  return labels
    .map((l) => {
      const meta = LABEL_COLOR_MAP[l.color];
      const base = l.name?.trim() || meta?.defaultName || l.color;
      return l.name?.trim() ? `${l.name.trim()} (${l.color})` : base;
    })
    .join(', ');
}

function formatMembersText(members) {
  if (!Array.isArray(members) || members.length === 0) return '';
  return members
    .map((m) => m?.name || m?.email || '')
    .filter(Boolean)
    .join(', ');
}

export function buildWorkspaceExcelBlob({
  workspace,
  account,
  detailedBoards = [],
  closedBoards = [],
}) {
  const exportedAt = formatIsoTimestamp(new Date());
  const wsName = workspace?.name || 'TaskBoard Workspace';

  const workspaceRows = [
    ['Workspace Name', wsName],
    ['Short Name', workspace?.shortName || ''],
    ['Visibility', workspace?.visibility || 'private'],
    ['Website', workspace?.website || ''],
    ['Description', workspace?.description || ''],
    ['Active Boards Count', detailedBoards.length],
    ['Closed Boards Count', closedBoards.length],
    ['Workspace Members Count', Array.isArray(workspace?.members) ? workspace.members.length : 0],
    ['Exported By Name', account?.name || ''],
    ['Exported By Username', account?.username || ''],
    ['Exported By Email', account?.email || ''],
    ['Exported At', exportedAt],
  ];

  const boardRows = [];
  const listRows = [];
  const cardRows = [];
  const checklistRows = [];
  const attachmentRows = [];

  for (const entry of detailedBoards) {
    const b = entry?.board || {};
    const lists = Array.isArray(entry?.lists) ? entry.lists : [];
    const cards = Array.isArray(entry?.cards) ? entry.cards : [];

    const listTitleById = new Map();
    const listCardCounts = new Map();
    for (const l of lists) {
      listTitleById.set(String(l._id), l.title || 'Untitled List');
      listCardCounts.set(String(l._id), 0);
    }
    for (const c of cards) {
      const lid = String(c.list || '');
      listCardCounts.set(lid, (listCardCounts.get(lid) || 0) + 1);
    }

    const memberNames = (b.members || [])
      .map((m) => {
        const u = m.user || {};
        const label = u.name || u.email || '';
        return label ? `${label} (${m.role || 'member'})` : '';
      })
      .filter(Boolean)
      .join(', ');

    boardRows.push([
      String(b._id || ''),
      b.title || 'Untitled Board',
      'Active',
      b.visibility || 'workspace',
      b.owner?.name || b.owner?.email || '',
      Array.isArray(b.members) ? b.members.length : 0,
      memberNames,
      lists.length,
      cards.length,
      formatIsoTimestamp(b.updatedAt),
      formatIsoTimestamp(b.createdAt),
    ]);

    for (const l of lists) {
      listRows.push([
        b.title || 'Untitled Board',
        l.title || 'Untitled List',
        typeof l.position === 'number' ? l.position : '',
        listCardCounts.get(String(l._id)) || 0,
        l.color || 'default',
        Boolean(l.isCollapsed),
        Boolean(l.isArchived),
      ]);
    }

    for (const c of cards) {
      const listTitle = listTitleById.get(String(c.list || '')) || '';
      const clProgress = getChecklistProgress(c.checklist);
      const dueStatus = getDueStatus(c.dueDate, c.isCompleted) || '';

      cardRows.push([
        b.title || 'Untitled Board',
        listTitle,
        c.title || '',
        Boolean(c.isCompleted),
        formatIsoTimestamp(c.dueDate),
        dueStatus,
        formatLabelsText(c.labels),
        formatMembersText(c.members),
        clProgress.total > 0 ? `${clProgress.completed}/${clProgress.total} (${clProgress.percent}%)` : '',
        c.description || '',
        Array.isArray(c.attachments) ? c.attachments.length : 0,
        c.coverColor || '',
        formatIsoTimestamp(c.createdAt),
        formatIsoTimestamp(c.updatedAt),
      ]);

      if (c.checklist && Array.isArray(c.checklist.items) && c.checklist.items.length > 0) {
        const checklistTitle = c.checklist.title || 'Checklist';
        for (const item of c.checklist.items) {
          checklistRows.push([
            b.title || 'Untitled Board',
            listTitle,
            c.title || '',
            checklistTitle,
            item.text || '',
            Boolean(item.completed),
          ]);
        }
      }

      if (Array.isArray(c.attachments) && c.attachments.length > 0) {
        for (const att of c.attachments) {
          attachmentRows.push([
            b.title || 'Untitled Board',
            listTitle,
            c.title || '',
            att.title || '',
            att.url || '',
            formatIsoTimestamp(att.createdAt),
          ]);
        }
      }
    }
  }

  for (const cb of closedBoards) {
    const memberNames = (cb.members || [])
      .map((m) => {
        const u = m.user || {};
        const label = u.name || u.email || '';
        return label ? `${label} (${m.role || 'member'})` : '';
      })
      .filter(Boolean)
      .join(', ');

    boardRows.push([
      String(cb._id || ''),
      cb.title || 'Untitled Board',
      'Closed',
      cb.visibility || 'workspace',
      cb.owner?.name || cb.owner?.email || '',
      Array.isArray(cb.members) ? cb.members.length : 0,
      memberNames,
      '',
      '',
      formatIsoTimestamp(cb.updatedAt),
      formatIsoTimestamp(cb.createdAt),
    ]);
  }

  return buildXlsxBlob([
    {
      name: 'Workspace',
      headers: ['Field', 'Value'],
      rows: workspaceRows,
    },
    {
      name: 'Boards',
      headers: [
        'Board ID',
        'Board Title',
        'Status',
        'Visibility',
        'Owner',
        'Member Count',
        'Members',
        'Lists Count',
        'Cards Count',
        'Updated At',
        'Created At',
      ],
      rows: boardRows,
    },
    {
      name: 'Lists',
      headers: ['Board', 'List Title', 'Position', 'Card Count', 'Color', 'Collapsed', 'Archived'],
      rows: listRows,
    },
    {
      name: 'Cards',
      headers: [
        'Board',
        'List',
        'Card Title',
        'Completed',
        'Due Date',
        'Due Status',
        'Labels',
        'Members',
        'Checklist Progress',
        'Description',
        'Attachments Count',
        'Cover Color',
        'Created At',
        'Updated At',
      ],
      rows: cardRows,
    },
    {
      name: 'Checklists',
      headers: ['Board', 'List', 'Card', 'Checklist Title', 'Item', 'Completed'],
      rows: checklistRows,
    },
    {
      name: 'Attachments',
      headers: ['Board', 'List', 'Card', 'Attachment Title', 'URL', 'Added At'],
      rows: attachmentRows,
    },
  ]);
}
