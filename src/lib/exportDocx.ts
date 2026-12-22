import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { StudioDesignConfig } from '../types/notesStudio';
import { parseMarkdownToBlocks, type StudioBlock } from './studioBlocks';

const MM_TO_TWIPS = 56.6929;
const A4_WIDTH_TWIPS = 11906;
const A4_HEIGHT_TWIPS = 16838;

function resolveDocxFont(fontFamily: string): string {
  if (fontFamily.includes('Serif Bengali')) return 'Noto Serif Bengali';
  if (fontFamily.includes('Bengali')) return 'Noto Sans Bengali';
  if (fontFamily.includes('Serif')) return 'Noto Serif';
  return 'Noto Sans';
}

function parseInlineRuns(text: string, font: string, sizeHalfPt: number, baseColor = '292723'): TextRun[] {
  const runs: TextRun[] = [];
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|==[^=]+==|`[^`]+`|\$[^$\n]+\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(
        new TextRun({
          text: text.slice(lastIndex, match.index),
          font,
          size: sizeHalfPt,
          color: baseColor,
        })
      );
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          bold: true,
          font,
          size: sizeHalfPt,
          color: baseColor,
        })
      );
    } else if (token.startsWith('__') && token.endsWith('__')) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          underline: {},
          font,
          size: sizeHalfPt,
          color: baseColor,
        })
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          italics: true,
          font,
          size: sizeHalfPt,
          color: baseColor,
        })
      );
    } else if (token.startsWith('==') && token.endsWith('==')) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          highlight: 'yellow',
          font,
          size: sizeHalfPt,
          color: baseColor,
        })
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: 'Consolas',
          size: Math.max(16, sizeHalfPt - 2),
          color: baseColor,
        })
      );
    } else if (token.startsWith('$') && token.endsWith('$')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          italics: true,
          font,
          size: sizeHalfPt,
          color: baseColor,
        })
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    runs.push(
      new TextRun({
        text: text.slice(lastIndex),
        font,
        size: sizeHalfPt,
        color: baseColor,
      })
    );
  }

  if (runs.length === 0) {
    runs.push(new TextRun({ text: '', font, size: sizeHalfPt, color: baseColor }));
  }

  return runs;
}

function buildDocxChildren(
  blocks: StudioBlock[],
  design: StudioDesignConfig,
  title: string,
  subjectName?: string,
  chapterLabel?: string
): (Paragraph | Table)[] {
  const font = resolveDocxFont(design.fontFamily);
  const bodySize = Math.round(design.fontSizePt * 2); // half-points
  const lineTwips = Math.round(design.lineSpacing * 240);
  const accentHex = design.inkFriendly ? '292723' : 'FF6A00';
  const children: (Paragraph | Table)[] = [];

  if (design.showSubjectHeader) {
    const metaParts = [subjectName, chapterLabel].filter(Boolean).join(' · ');
    if (metaParts) {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: metaParts,
              font,
              size: 18,
              bold: true,
              color: accentHex,
            }),
          ],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: title || 'Study Notes',
          font,
          size: Math.round((design.fontSizePt + 7) * 2),
          bold: true,
          color: '292723',
        }),
      ],
    })
  );

  for (const block of blocks) {
    switch (block.type) {
      case 'heading1':
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 220, after: 100, line: lineTwips },
            children: parseInlineRuns(block.text, font, Math.round((design.fontSizePt + 4) * 2)),
          })
        );
        break;
      case 'heading2':
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 180, after: 80, line: lineTwips },
            children: parseInlineRuns(block.text, font, Math.round((design.fontSizePt + 2) * 2)),
          })
        );
        break;
      case 'heading3':
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            spacing: { before: 140, after: 60, line: lineTwips },
            children: parseInlineRuns(block.text, font, Math.round((design.fontSizePt + 1) * 2)),
          })
        );
        break;
      case 'paragraph':
        children.push(
          new Paragraph({
            spacing: { after: 110, line: lineTwips },
            children: parseInlineRuns(block.text, font, bodySize),
          })
        );
        break;
      case 'bulletList':
        for (const item of block.items ?? []) {
          children.push(
            new Paragraph({
              bullet: { level: 0 },
              spacing: { after: 60, line: lineTwips },
              children: parseInlineRuns(item, font, bodySize),
            })
          );
        }
        break;
      case 'orderedList':
        (block.items ?? []).forEach((item, idx) => {
          children.push(
            new Paragraph({
              spacing: { after: 60, line: lineTwips },
              indent: { left: 360 },
              children: [
                new TextRun({ text: `${idx + 1}. `, bold: true, font, size: bodySize, color: '292723' }),
                ...parseInlineRuns(item, font, bodySize),
              ],
            })
          );
        });
        break;
      case 'checklist':
        for (const item of block.checklist ?? []) {
          children.push(
            new Paragraph({
              spacing: { after: 60, line: lineTwips },
              indent: { left: 300 },
              children: [
                new TextRun({
                  text: item.checked ? '☑ ' : '☐ ',
                  font,
                  size: bodySize,
                  color: accentHex,
                }),
                ...parseInlineRuns(item.text, font, bodySize),
              ],
            })
          );
        }
        break;
      case 'equation':
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 120 },
            shading: design.inkFriendly
              ? undefined
              : { type: ShadingType.CLEAR, color: 'auto', fill: 'F5F0E6' },
            children: [
              new TextRun({
                text: block.text,
                font: 'Cambria Math',
                italics: true,
                size: Math.round((design.fontSizePt + 1) * 2),
                color: '292723',
              }),
            ],
          })
        );
        break;
      case 'callout': {
        const prefix =
          block.calloutTag === 'source'
            ? '[Source-Supported] '
            : block.calloutTag === 'added'
            ? '[Added Explanation] '
            : '';
        children.push(
          new Paragraph({
            spacing: { before: 100, after: 100, line: lineTwips },
            indent: { left: 240, right: 160 },
            shading: design.inkFriendly
              ? undefined
              : { type: ShadingType.CLEAR, color: 'auto', fill: block.calloutTag === 'added' ? 'FFF4EB' : 'F5F0E6' },
            children: [
              ...(prefix
                ? [
                    new TextRun({
                      text: prefix,
                      bold: true,
                      font,
                      size: bodySize,
                      color: block.calloutTag === 'added' ? 'B45309' : '292723',
                    }),
                  ]
                : []),
              ...parseInlineRuns(block.text, font, bodySize),
            ],
          })
        );
        break;
      }
      case 'image':
        children.push(
          new Paragraph({
            spacing: { before: 80, after: 80 },
            children: [
              new TextRun({
                text: `[Diagram / Image: ${block.imageAlt || 'Embedded visual'}]`,
                italics: true,
                font,
                size: bodySize,
                color: '665F54',
              }),
            ],
          })
        );
        break;
      case 'table': {
        const rows = block.rows ?? [];
        if (rows.length > 0) {
          const tableRows = rows.map(
            (row, rowIdx) =>
              new TableRow({
                children: row.map(
                  (cell) =>
                    new TableCell({
                      shading:
                        rowIdx === 0 && !design.inkFriendly
                          ? { type: ShadingType.CLEAR, color: 'auto', fill: 'EAE2D3' }
                          : undefined,
                      margins: { top: 80, bottom: 80, left: 120, right: 120 },
                      children: [
                        new Paragraph({
                          spacing: { after: 0 },
                          children: [
                            new TextRun({
                              text: cell,
                              bold: rowIdx === 0,
                              font,
                              size: Math.max(16, bodySize - 1),
                              color: '292723',
                            }),
                          ],
                        }),
                      ],
                    })
                ),
              })
          );
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: 'DDD4C3' },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: 'DDD4C3' },
                left: { style: BorderStyle.SINGLE, size: 4, color: 'DDD4C3' },
                right: { style: BorderStyle.SINGLE, size: 4, color: 'DDD4C3' },
                insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'DDD4C3' },
                insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'DDD4C3' },
              },
              rows: tableRows,
            })
          );
          children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
        }
        break;
      }
      case 'pageBreak':
        children.push(new Paragraph({ children: [new PageBreak()] }));
        break;
    }
  }

  return children;
}

export async function generateA4DocxBlob(params: {
  title: string;
  content: string;
  design: StudioDesignConfig;
  subjectName?: string;
  chapterLabel?: string;
}): Promise<Blob> {
  const { title, content, design, subjectName, chapterLabel } = params;
  const blocks = parseMarkdownToBlocks(content);
  const marginTwips = Math.round(design.marginMm * MM_TO_TWIPS);
  const font = resolveDocxFont(design.fontFamily);

  const headerLabel = design.headerText || [subjectName, chapterLabel].filter(Boolean).join(' · ');
  const footerLabel = design.footerText || 'Gradly Study Notes';

  const doc = new Document({
    creator: 'Gradly Notes Studio',
    title: title || 'Study Notes',
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH_TWIPS,
              height: A4_HEIGHT_TWIPS,
            },
            margin: {
              top: marginTwips,
              bottom: marginTwips,
              left: marginTwips,
              right: marginTwips,
            },
          },
        },
        headers: headerLabel
          ? {
              default: new Header({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: headerLabel,
                        font,
                        size: 16,
                        color: '665F54',
                      }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        footers:
          footerLabel || design.showPageNumbers
            ? {
                default: new Footer({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        ...(footerLabel
                          ? [
                              new TextRun({
                                text: `${footerLabel}${design.showPageNumbers ? '   ·   ' : ''}`,
                                font,
                                size: 16,
                                color: '665F54',
                              }),
                            ]
                          : []),
                        ...(design.showPageNumbers
                          ? [
                              new TextRun({ text: 'Page ', font, size: 16, color: '665F54' }),
                              new TextRun({ children: [PageNumber.CURRENT], font, size: 16, color: '665F54' }),
                              new TextRun({ text: ' of ', font, size: 16, color: '665F54' }),
                              new TextRun({ children: [PageNumber.TOTAL_PAGES], font, size: 16, color: '665F54' }),
                            ]
                          : []),
                      ],
                    }),
                  ],
                }),
              }
            : undefined,
        children: buildDocxChildren(blocks, design, title, subjectName, chapterLabel),
      },
    ],
  });

  return Packer.toBlob(doc);
}
