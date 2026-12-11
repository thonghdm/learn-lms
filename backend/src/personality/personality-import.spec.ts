import { buildXlsxBuffer } from '../admin/courses/spreadsheet.helpers';
import { readPersonalityQuestions } from './personality-import.controller';

const header = ['code', 'dimension', 'trait', 'vi', 'en', 'zh-TW'];
const valid = ['TEST', 'EI', 'E', 'Câu hỏi', 'Question', '問題'];

function workbook(rows: string[][]) {
  return { originalname: 'questions.xlsx', mimetype: '', buffer: buildXlsxBuffer('Questions', rows) };
}

describe('personality Excel rows', () => {
  it('reads the template columns and preserves three languages', () => {
    expect(readPersonalityQuestions(workbook([header, valid]))[0]).toEqual({
      rowNumber: 2,
      question: { code: 'TEST', dimension: 'EI', trait: 'E', prompt: { vi: 'Câu hỏi', en: 'Question', 'zh-TW': '問題' } },
      errors: [],
    });
  });

  it('reports duplicate codes, incompatible traits and missing translations by row', () => {
    expect(readPersonalityQuestions(workbook([header, valid, ['test', 'EI', 'J', 'Câu hỏi']]))[1])
      .toMatchObject({ rowNumber: 3, errors: ['trait', 'prompt', 'duplicate'] });
  });

  it('rejects a workbook with unexpected headers', () => {
    expect(() => readPersonalityQuestions(workbook([['wrong'], valid]))).toThrow('invalidWorkbookHeader');
  });
});
