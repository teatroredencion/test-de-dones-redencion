(() => {
  const spreadsheetNamespace =
    "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const documentRelationshipNamespace =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageRelationshipNamespace =
    "http://schemas.openxmlformats.org/package/2006/relationships";
  const maxEntryBytes = 5 * 1024 * 1024;
  const maxWorkbookBytes = 10 * 1024 * 1024;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const crcTable = Array.from({ length: 256 }, (_, value) => {
    let crc = value;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    return crc >>> 0;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    bytes.forEach((byte) => {
      crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    });
    return (crc ^ 0xffffffff) >>> 0;
  }

  function xmlEscape(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function columnName(index) {
    let name = "";
    let value = index + 1;
    while (value > 0) {
      const remainder = (value - 1) % 26;
      name = String.fromCharCode(65 + remainder) + name;
      value = Math.floor((value - 1) / 26);
    }
    return name;
  }

  function worksheetXml(sheet) {
    const instructions = sheet.instructions ?? [];
    const tableHeaderRow = instructions.length ? instructions.length + 2 : 1;
    const rows = instructions.length
      ? [...instructions, [], sheet.headers, ...sheet.rows]
      : [sheet.headers, ...sheet.rows];
    const lastRow = rows.length;
    const tableLastRow = tableHeaderRow + sheet.rows.length;
    const tableLastColumn = columnName(sheet.headers.length - 1);
    const sheetRows = rows
      .map((row, rowIndex) => {
        const rowNumber = rowIndex + 1;
        const cells = row
          .map((value, columnIndex) => {
            const reference = `${columnName(columnIndex)}${rowNumber}`;
            if (value === null || value === undefined || value === "") {
              return `<c r="${reference}"/>`;
            }
            if (typeof value === "number") {
              return `<c r="${reference}"><v>${value}</v></c>`;
            }
            return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
          })
          .join("");
        return `<row r="${rowNumber}">${cells}</row>`;
      })
      .join("");
    const validationRange = `C${tableHeaderRow + 1}:C${tableLastRow}`;

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="${spreadsheetNamespace}">
  <dimension ref="A1:${tableLastColumn}${lastRow}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="${tableHeaderRow}" topLeftCell="A${tableHeaderRow + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${tableHeaderRow + 1}" sqref="A${tableHeaderRow + 1}"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  <cols><col min="1" max="1" width="10" customWidth="1"/><col min="2" max="2" width="90" customWidth="1"/><col min="3" max="3" width="22" customWidth="1"/></cols>
  <sheetData>${sheetRows}</sheetData>
  <autoFilter ref="A${tableHeaderRow}:${tableLastColumn}${tableLastRow}"/>
  <dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${validationRange}"><formula1>"0,1,2,3,4"</formula1></dataValidation></dataValidations>
</worksheet>`;
  }

  function createArchive(files) {
    const localParts = [];
    const centralParts = [];
    let localOffset = 0;
    let centralSize = 0;
    const date = 33;

    for (const [name, content] of Object.entries(files)) {
      const nameBytes = encoder.encode(name);
      const contentBytes = encoder.encode(content);
      const checksum = crc32(contentBytes);
      const local = new Uint8Array(30 + nameBytes.length + contentBytes.length);
      const localView = new DataView(local.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0, true);
      localView.setUint16(8, 0, true);
      localView.setUint16(10, 0, true);
      localView.setUint16(12, date, true);
      localView.setUint32(14, checksum, true);
      localView.setUint32(18, contentBytes.length, true);
      localView.setUint32(22, contentBytes.length, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      local.set(contentBytes, 30 + nameBytes.length);
      localParts.push(local);

      const central = new Uint8Array(46 + nameBytes.length);
      const centralView = new DataView(central.buffer);
      centralView.setUint32(0, 0x02014b50, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 0, true);
      centralView.setUint16(10, 0, true);
      centralView.setUint16(12, 0, true);
      centralView.setUint16(14, date, true);
      centralView.setUint32(16, checksum, true);
      centralView.setUint32(20, contentBytes.length, true);
      centralView.setUint32(24, contentBytes.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint16(30, 0, true);
      centralView.setUint16(32, 0, true);
      centralView.setUint16(34, 0, true);
      centralView.setUint16(36, 0, true);
      centralView.setUint32(38, 0, true);
      centralView.setUint32(42, localOffset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);

      localOffset += local.length;
      centralSize += central.length;
    }

    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(4, 0, true);
    endView.setUint16(6, 0, true);
    endView.setUint16(8, centralParts.length, true);
    endView.setUint16(10, centralParts.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, localOffset, true);
    endView.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, end], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }

  function createWorkbook(sheets) {
    if (!Array.isArray(sheets) || sheets.length < 1 || sheets.length > 2) {
      throw new Error("El archivo debe contener una o dos hojas de evaluación.");
    }

    const sheetOverrides = sheets
      .map(
        (_, index) =>
          `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join("");
    const sheetDefinitions = sheets
      .map(
        (sheet, index) =>
          `<sheet name="${xmlEscape(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
      )
      .join("");
    const sheetRelationships = sheets
      .map(
        (_, index) =>
          `<Relationship Id="rId${index + 1}" Type="${documentRelationshipNamespace}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
      )
      .join("");
    const files = {
      "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheetOverrides}
</Types>`,
      "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${packageRelationshipNamespace}">
  <Relationship Id="rId1" Type="${documentRelationshipNamespace}/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
      "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="${spreadsheetNamespace}" xmlns:r="${documentRelationshipNamespace}">
  <bookViews><workbookView activeTab="0"/></bookViews>
  <sheets>${sheetDefinitions}</sheets>
</workbook>`,
      "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${packageRelationshipNamespace}">${sheetRelationships}</Relationships>`,
    };

    sheets.forEach((sheet, index) => {
      files[`xl/worksheets/sheet${index + 1}.xml`] = worksheetXml(sheet);
    });
    return createArchive(files);
  }

  function normalizePath(path) {
    const segments = [];
    for (const segment of path.split("/")) {
      if (!segment || segment === ".") continue;
      if (segment === "..") segments.pop();
      else segments.push(segment);
    }
    return segments.join("/");
  }

  async function inflateEntry(bytes) {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxEntryBytes) {
        await reader.cancel();
        throw new Error("Una hoja del archivo Excel supera el tamaño máximo permitido.");
      }
      chunks.push(value);
    }

    const content = new Uint8Array(size);
    let offset = 0;
    chunks.forEach((chunk) => {
      content.set(chunk, offset);
      offset += chunk.length;
    });
    return content;
  }

  async function readArchive(file) {
    if (file.size > maxWorkbookBytes) {
      throw new Error("El archivo Excel supera el tamaño máximo de 10 MB.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const searchStart = Math.max(0, bytes.length - 65_557);
    let endOffset = -1;
    for (let offset = bytes.length - 22; offset >= searchStart; offset -= 1) {
      if (view.getUint32(offset, true) === 0x06054b50) {
        endOffset = offset;
        break;
      }
    }
    if (endOffset < 0) throw new Error("El archivo no es un libro .xlsx válido.");

    const entryCount = view.getUint16(endOffset + 10, true);
    let centralOffset = view.getUint32(endOffset + 16, true);
    let totalUncompressedSize = 0;
    const entries = new Map();
    for (let index = 0; index < entryCount; index += 1) {
      if (view.getUint32(centralOffset, true) !== 0x02014b50) {
        throw new Error("No se pudo leer el contenido del archivo Excel.");
      }
      const flags = view.getUint16(centralOffset + 8, true);
      const method = view.getUint16(centralOffset + 10, true);
      const expectedCrc = view.getUint32(centralOffset + 16, true);
      const compressedSize = view.getUint32(centralOffset + 20, true);
      const uncompressedSize = view.getUint32(centralOffset + 24, true);
      const nameLength = view.getUint16(centralOffset + 28, true);
      const extraLength = view.getUint16(centralOffset + 30, true);
      const commentLength = view.getUint16(centralOffset + 32, true);
      const localOffset = view.getUint32(centralOffset + 42, true);
      if (flags & 1) throw new Error("El archivo Excel está protegido o cifrado.");
      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
        throw new Error("Este archivo Excel usa un formato ZIP no compatible.");
      }
      if (uncompressedSize > maxEntryBytes) {
        throw new Error("Una hoja del archivo Excel supera el tamaño máximo permitido.");
      }
      totalUncompressedSize += uncompressedSize;
      if (totalUncompressedSize > maxWorkbookBytes) {
        throw new Error("El contenido descomprimido del archivo Excel es demasiado grande.");
      }

      const nameStart = centralOffset + 46;
      const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
      if (view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error("El archivo Excel está incompleto.");
      }
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
      let content;
      if (method === 0) {
        content = compressed.slice();
      } else if (method === 8 && typeof DecompressionStream !== "undefined") {
        content = await inflateEntry(compressed);
      } else {
        throw new Error("Este navegador no puede descomprimir el archivo Excel.");
      }
      if (content.length !== uncompressedSize || crc32(content) !== expectedCrc) {
        throw new Error("El archivo Excel está dañado o incompleto.");
      }
      entries.set(name, content);
      centralOffset += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
  }

  function parseXml(bytes, description) {
    const document = new DOMParser().parseFromString(decoder.decode(bytes), "application/xml");
    if (document.getElementsByTagName("parsererror").length) {
      throw new Error(`No se pudo leer ${description} del archivo Excel.`);
    }
    return document;
  }

  function parseWorksheet(bytes, sharedStrings) {
    const document = parseXml(bytes, "una hoja");
    const rows = new Map();
    const rowElements = document.getElementsByTagNameNS(spreadsheetNamespace, "row");
    for (const rowElement of rowElements) {
      const rowNumber = Number(rowElement.getAttribute("r"));
      const cells = new Map();
      for (const cell of rowElement.getElementsByTagNameNS(spreadsheetNamespace, "c")) {
        const reference = cell.getAttribute("r").match(/^([A-Z]+)\d+$/i);
        if (!reference) continue;
        const type = cell.getAttribute("t");
        let value = "";
        if (type === "inlineStr") {
          value = cell.getElementsByTagNameNS(spreadsheetNamespace, "is")[0]?.textContent ?? "";
        } else {
          const raw = cell.getElementsByTagNameNS(spreadsheetNamespace, "v")[0]?.textContent ?? "";
          value = type === "s" ? sharedStrings[Number(raw)] ?? "" : raw;
        }
        cells.set(reference[1].toUpperCase(), value);
      }
      rows.set(rowNumber, cells);
    }
    return rows;
  }

  async function readWorkbook(file) {
    const entries = await readArchive(file);
    const workbookBytes = entries.get("xl/workbook.xml");
    const relationshipsBytes = entries.get("xl/_rels/workbook.xml.rels");
    if (!workbookBytes || !relationshipsBytes) {
      throw new Error("El archivo no contiene un libro Excel compatible.");
    }

    const workbook = parseXml(workbookBytes, "el libro");
    const relationships = parseXml(relationshipsBytes, "las relaciones");
    const targets = new Map();
    for (const relationship of relationships.getElementsByTagNameNS(
      packageRelationshipNamespace,
      "Relationship",
    )) {
      const target = relationship.getAttribute("Target");
      targets.set(
        relationship.getAttribute("Id"),
        normalizePath(target.startsWith("/") ? target : `xl/${target}`),
      );
    }

    const sharedStringsBytes = entries.get("xl/sharedStrings.xml");
    const sharedStrings = sharedStringsBytes
      ? [...parseXml(sharedStringsBytes, "las cadenas compartidas")
          .getElementsByTagNameNS(spreadsheetNamespace, "si")]
          .map((item) => item.textContent ?? "")
      : [];
    const sheets = new Map();
    for (const sheet of workbook.getElementsByTagNameNS(spreadsheetNamespace, "sheet")) {
      const name = sheet.getAttribute("name");
      const relationshipId = sheet.getAttributeNS(documentRelationshipNamespace, "id");
      const path = targets.get(relationshipId);
      const bytes = path ? entries.get(path) : null;
      if (!bytes) throw new Error(`No se encontró la hoja "${name}" dentro del archivo.`);
      sheets.set(name, parseWorksheet(bytes, sharedStrings));
    }
    return sheets;
  }

  window.DONES_XLSX = { createWorkbook, readWorkbook };
})();
