import { CourseStatus } from '@/types';
import { Locale } from './types';

export interface AdminCoursesDictionary {
  page: {
    eyebrow: string;
    title: string;
    description: string;
    createButton: string;
    languageLabel: string;
  };
  toolbar: {
    searchPlaceholder: string;
    searchAriaLabel: string;
    clearSearch: string;
    statusFilterLabel: string;
    statusAll: string;
    instructorFilterLabel: string;
    instructorAll: string;
    sortLabel: string;
    sortOptions: {
      updated_desc: string;
      created_desc: string;
      title_asc: string;
      title_desc: string;
    };
    resetFilters: string;
  };
  status: Record<CourseStatus, string>;
  table: {
    caption: (count: number) => string;
    columns: {
      course: string;
      code: string;
      content: string;
      status: string;
      updatedAt: string;
      actions: string;
    };
    noCode: string;
    unassignedInstructor: string;
    lessonsCount: (count: number) => string;
    learnersCount: (count: number) => string;
    free: string;
    loadingLabel: string;
  };
  actions: {
    menuAriaLabel: (title: string) => string;
    viewDetails: string;
    edit: string;
    duplicate: string;
    publish: string;
    moveToDraft: string;
    archive: string;
    restoreDraft: string;
    delete: string;
    deleteDisabledHint: string;
  };
  confirmations: {
    archiveTitle: (title: string) => string;
    archiveDescription: string;
    archiveConfirm: string;
    archiving: string;
    deleteTitle: (title: string) => string;
    deleteDescription: string;
    deleteConfirm: string;
    deleting: string;
    cancel: string;
  };
  drawer: {
    titleFallback: string;
    subtitle: string;
    loading: string;
    loadError: string;
    retry: string;
    descriptionHeading: string;
    noDescription: string;
    metadata: {
      code: string;
      instructor: string;
      price: string;
      lessons: string;
      learners: string;
      createdAt: string;
      updatedAt: string;
    };
    lessonsHeading: (count: number) => string;
    noLessons: string;
    lessonVideo: string;
    lessonText: string;
    manageLessonsButton: string;
    editButton: string;
    closeButton: string;
  };
  modal: {
    createTitle: string;
    createDescription: string;
    createSubmit: string;
    creating: string;
    editTitle: string;
    editDescription: string;
    editSubmit: string;
    saving: string;
    cancel: string;
    fields: {
      title: string;
      titlePlaceholder: string;
      code: string;
      codePlaceholder: string;
      codeHint: string;
      description: string;
      descriptionPlaceholder: string;
      price: string;
      priceHint: string;
      instructor: string;
      instructorPlaceholder: string;
      noInstructors: string;
      imageUrl: string;
      imageUrlPlaceholder: string;
      imageUrlHint: string;
      status: string;
      statusHints: Record<CourseStatus, string>;
    };
    validation: {
      titleRequired: string;
      titleMin: string;
      descriptionRequired: string;
      descriptionMin: string;
      priceMin: string;
      instructorRequired: string;
      codeInvalid: string;
      imageUrlInvalid: string;
    };
  };
  pagination: {
    summary: (from: number, to: number, total: number) => string;
    rowsPerPage: string;
    previous: string;
    next: string;
    pageOf: (page: number, totalPages: number) => string;
  };
  states: {
    emptyTitle: string;
    emptyDescription: string;
    noResultsTitle: string;
    noResultsDescription: string;
    errorTitle: string;
    loadFailed: string;
    instructorsLoadFailed: string;
  };
  toasts: {
    created: (title: string) => string;
    createFailed: string;
    updated: string;
    updateFailed: string;
    duplicated: (title: string) => string;
    duplicateFailed: string;
    statusUpdated: (statusLabel: string) => string;
    statusUpdateFailed: string;
    deleted: string;
    deleteFailed: string;
  };
}

export const adminCoursesDictionary: Record<Locale, AdminCoursesDictionary> = {
  vi: {
    page: {
      eyebrow: 'Bảng điều khiển',
      title: 'Quản lý khóa học',
      description: 'Quản lý, tổ chức và cập nhật các khóa đào tạo trong hệ thống.',
      createButton: 'Tạo khóa học',
      languageLabel: 'Ngôn ngữ hiển thị',
    },
    toolbar: {
      searchPlaceholder: 'Tìm theo tên hoặc mã khóa học...',
      searchAriaLabel: 'Tìm kiếm khóa học',
      clearSearch: 'Xóa từ khóa',
      statusFilterLabel: 'Trạng thái',
      statusAll: 'Tất cả trạng thái',
      instructorFilterLabel: 'Giảng viên',
      instructorAll: 'Tất cả giảng viên',
      sortLabel: 'Sắp xếp',
      sortOptions: {
        updated_desc: 'Mới cập nhật',
        created_desc: 'Mới tạo',
        title_asc: 'Tên A–Z',
        title_desc: 'Tên Z–A',
      },
      resetFilters: 'Đặt lại bộ lọc',
    },
    status: {
      PUBLISHED: 'Đã xuất bản',
      DRAFT: 'Bản nháp',
      ARCHIVED: 'Đã lưu trữ',
    },
    table: {
      caption: count => `Danh sách khóa học (${count})`,
      columns: {
        course: 'Khóa học',
        code: 'Mã khóa',
        content: 'Nội dung',
        status: 'Trạng thái',
        updatedAt: 'Cập nhật',
        actions: 'Thao tác',
      },
      noCode: '—',
      unassignedInstructor: 'Chưa phân công',
      lessonsCount: count => `${count} bài học`,
      learnersCount: count => `${count} học viên`,
      free: 'Miễn phí',
      loadingLabel: 'Đang tải danh sách khóa học',
    },
    actions: {
      menuAriaLabel: title => `Thao tác cho khóa học ${title}`,
      viewDetails: 'Xem chi tiết',
      edit: 'Chỉnh sửa',
      duplicate: 'Nhân bản',
      publish: 'Xuất bản',
      moveToDraft: 'Chuyển về nháp',
      archive: 'Lưu trữ',
      restoreDraft: 'Khôi phục về nháp',
      delete: 'Xóa khóa học',
      deleteDisabledHint: 'Khóa đã có học viên — chỉ có thể lưu trữ',
    },
    confirmations: {
      archiveTitle: title => `Lưu trữ khóa học “${title}”?`,
      archiveDescription:
        'Khóa học sẽ bị ẩn khỏi danh mục công khai nhưng toàn bộ dữ liệu học tập và chứng chỉ đã cấp vẫn được bảo toàn.',
      archiveConfirm: 'Lưu trữ khóa học',
      archiving: 'Đang lưu trữ…',
      deleteTitle: title => `Xóa khóa học “${title}”?`,
      deleteDescription:
        'Thao tác này sẽ xóa vĩnh viễn khóa học cùng các bài học bên trong và không thể hoàn tác.',
      deleteConfirm: 'Xóa khóa học',
      deleting: 'Đang xóa…',
      cancel: 'Hủy',
    },
    drawer: {
      titleFallback: 'Chi tiết khóa học',
      subtitle: 'Xem nhanh thông tin và cấu trúc nội dung khóa học.',
      loading: 'Đang tải chi tiết khóa học…',
      loadError: 'Không thể tải thông tin chi tiết của khóa học này.',
      retry: 'Thử lại',
      descriptionHeading: 'Mô tả khóa học',
      noDescription: 'Chưa có mô tả.',
      metadata: {
        code: 'Mã khóa',
        instructor: 'Người tạo / Giảng viên',
        price: 'Học phí',
        lessons: 'Số bài học',
        learners: 'Lượt đăng ký',
        createdAt: 'Ngày tạo',
        updatedAt: 'Cập nhật gần nhất',
      },
      lessonsHeading: count => `Nội dung bài học (${count})`,
      noLessons: 'Khóa học chưa có bài học nào. Bạn có thể thêm bài học tại mục Bài học.',
      lessonVideo: 'Video',
      lessonText: 'Tài liệu',
      manageLessonsButton: 'Quản lý bài học',
      editButton: 'Chỉnh sửa',
      closeButton: 'Đóng',
    },
    modal: {
      createTitle: 'Tạo khóa học mới',
      createDescription: 'Thiết lập thông tin cơ bản. Bạn có thể bổ sung bài học sau khi tạo.',
      createSubmit: 'Tạo khóa học',
      creating: 'Đang tạo…',
      editTitle: 'Chỉnh sửa khóa học',
      editDescription: 'Cập nhật thông tin khóa học và trạng thái hiển thị.',
      editSubmit: 'Lưu thay đổi',
      saving: 'Đang lưu…',
      cancel: 'Hủy',
      fields: {
        title: 'Tên khóa học',
        titlePlaceholder: 'Ví dụ: Quy trình vận hành cửa hàng chuẩn',
        code: 'Mã khóa học',
        codePlaceholder: 'Ví dụ: SOP-101',
        codeHint: 'Tùy chọn. Chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.',
        description: 'Mô tả khóa học',
        descriptionPlaceholder: 'Tóm tắt mục tiêu và nội dung chính của khóa đào tạo...',
        price: 'Học phí (USD)',
        priceHint: 'Nhập 0 cho khóa miễn phí / đào tạo nội bộ.',
        instructor: 'Giảng viên phụ trách',
        instructorPlaceholder: 'Chọn giảng viên',
        noInstructors: 'Chưa có giảng viên khả dụng',
        imageUrl: 'Ảnh bìa (URL)',
        imageUrlPlaceholder: 'https://example.com/cover.jpg hoặc /images/courses/...',
        imageUrlHint: 'Tùy chọn. Hỗ trợ URL https:// hoặc đường dẫn nội bộ /images/.',
        status: 'Trạng thái',
        statusHints: {
          DRAFT: 'Bản nháp — chỉ hiển thị trong trang quản trị.',
          PUBLISHED: 'Đã xuất bản — hiển thị cho học viên trong danh mục.',
          ARCHIVED: 'Đã lưu trữ — ẩn khỏi danh mục mới nhưng giữ nguyên lịch sử học.',
        },
      },
      validation: {
        titleRequired: 'Vui lòng nhập tên khóa học.',
        titleMin: 'Tên khóa học phải có ít nhất 3 ký tự.',
        descriptionRequired: 'Vui lòng nhập mô tả ngắn cho khóa học.',
        descriptionMin: 'Mô tả khóa học cần ít nhất 10 ký tự.',
        priceMin: 'Học phí không được âm. Nhập 0 nếu miễn phí.',
        instructorRequired: 'Vui lòng chọn giảng viên phụ trách.',
        codeInvalid: 'Mã khóa chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.',
        imageUrlInvalid: 'Ảnh bìa phải là URL http(s):// hợp lệ hoặc bắt đầu bằng /images/.',
      },
    },
    pagination: {
      summary: (from, to, total) => `Hiển thị ${from}–${to} trên ${total} khóa học`,
      rowsPerPage: 'Mỗi trang',
      previous: 'Trước',
      next: 'Sau',
      pageOf: (page, totalPages) => `Trang ${page} / ${totalPages}`,
    },
    states: {
      emptyTitle: 'Chưa có khóa học nào',
      emptyDescription: 'Tạo khóa học đầu tiên để bắt đầu tổ chức chương trình đào tạo.',
      noResultsTitle: 'Không tìm thấy khóa học phù hợp',
      noResultsDescription: 'Thử thay đổi từ khóa tìm kiếm hoặc đặt lại các bộ lọc hiện tại.',
      errorTitle: 'Không thể tải danh sách khóa học',
      loadFailed: 'Không thể tải danh sách khóa học.',
      instructorsLoadFailed: 'Không thể tải danh sách giảng viên.',
    },
    toasts: {
      created: title => `Đã tạo khóa học “${title}”`,
      createFailed: 'Không thể tạo khóa học.',
      updated: 'Đã cập nhật khóa học',
      updateFailed: 'Không thể lưu thay đổi khóa học.',
      duplicated: title => `Đã nhân bản thành “${title}” (Bản nháp)`,
      duplicateFailed: 'Không thể nhân bản khóa học.',
      statusUpdated: statusLabel => `Đã chuyển trạng thái sang “${statusLabel}”`,
      statusUpdateFailed: 'Không thể cập nhật trạng thái khóa học.',
      deleted: 'Đã xóa khóa học',
      deleteFailed: 'Không thể xóa khóa học.',
    },
  },
  'zh-TW': {
    page: {
      eyebrow: '控制台',
      title: '課程管理',
      description: '管理、組織及更新系統中的培訓課程。',
      createButton: '建立課程',
      languageLabel: '顯示語言',
    },
    toolbar: {
      searchPlaceholder: '搜尋課程名稱或課程代碼...',
      searchAriaLabel: '搜尋課程',
      clearSearch: '清除搜尋',
      statusFilterLabel: '狀態',
      statusAll: '全部狀態',
      instructorFilterLabel: '講師',
      instructorAll: '全部講師',
      sortLabel: '排序方式',
      sortOptions: {
        updated_desc: '最近更新',
        created_desc: '最新建立',
        title_asc: '名稱 A–Z',
        title_desc: '名稱 Z–A',
      },
      resetFilters: '重設篩選',
    },
    status: {
      PUBLISHED: '已發布',
      DRAFT: '草稿',
      ARCHIVED: '已封存',
    },
    table: {
      caption: count => `課程清單（共 ${count} 筆）`,
      columns: {
        course: '課程',
        code: '課程代碼',
        content: '內容',
        status: '狀態',
        updatedAt: '更新時間',
        actions: '操作',
      },
      noCode: '—',
      unassignedInstructor: '未指派',
      lessonsCount: count => `${count} 個單元`,
      learnersCount: count => `${count} 位學員`,
      free: '免費',
      loadingLabel: '正在載入課程清單',
    },
    actions: {
      menuAriaLabel: title => `課程「${title}」的操作選單`,
      viewDetails: '檢視詳情',
      edit: '編輯',
      duplicate: '複製課程',
      publish: '發布課程',
      moveToDraft: '轉為草稿',
      archive: '封存課程',
      restoreDraft: '還原為草稿',
      delete: '刪除課程',
      deleteDisabledHint: '已有學員紀錄，僅可封存',
    },
    confirmations: {
      archiveTitle: title => `確定要封存「${title}」嗎？`,
      archiveDescription:
        '封存後課程將從公開目錄隱藏，但既有學員的學習紀錄與已核發證書會完整保留。',
      archiveConfirm: '確認封存',
      archiving: '封存中…',
      deleteTitle: title => `確定要刪除「${title}」嗎？`,
      deleteDescription: '此操作將永久刪除課程與其所有單元內容，且無法復原。',
      deleteConfirm: '確認刪除',
      deleting: '刪除中…',
      cancel: '取消',
    },
    drawer: {
      titleFallback: '課程詳情',
      subtitle: '快速檢視課程資訊與單元架構。',
      loading: '正在載入課程詳情…',
      loadError: '無法載入此課程的詳細資訊。',
      retry: '重試',
      descriptionHeading: '課程簡介',
      noDescription: '尚未填寫課程簡介。',
      metadata: {
        code: '課程代碼',
        instructor: '建立者／講師',
        price: '價格',
        lessons: '單元數',
        learners: '報名人數',
        createdAt: '建立時間',
        updatedAt: '最後更新',
      },
      lessonsHeading: count => `課程單元（${count}）`,
      noLessons: '此課程尚未建立單元，可前往單元管理頁面新增內容。',
      lessonVideo: '影片',
      lessonText: '教材',
      manageLessonsButton: '管理單元',
      editButton: '編輯課程',
      closeButton: '關閉',
    },
    modal: {
      createTitle: '建立新課程',
      createDescription: '填寫課程基本資料，建立後可繼續新增單元內容。',
      createSubmit: '建立課程',
      creating: '建立中…',
      editTitle: '編輯課程',
      editDescription: '更新課程資訊與發布狀態。',
      editSubmit: '儲存變更',
      saving: '儲存中…',
      cancel: '取消',
      fields: {
        title: '課程名稱',
        titlePlaceholder: '例如：門市標準作業流程（SOP）',
        code: '課程代碼',
        codePlaceholder: '例如：SOP-101',
        codeHint: '選填。僅允許英文字母、數字、點、底線或連字號。',
        description: '課程簡介',
        descriptionPlaceholder: '簡要說明課程目標與學習重點...',
        price: '價格（USD）',
        priceHint: '免費或內部培訓課程請輸入 0。',
        instructor: '負責講師',
        instructorPlaceholder: '選擇講師',
        noInstructors: '目前沒有可選講師',
        imageUrl: '封面圖片網址',
        imageUrlPlaceholder: 'https://example.com/cover.jpg 或 /images/courses/...',
        imageUrlHint: '選填。支援 https:// 網址或 /images/ 內部路徑。',
        status: '狀態',
        statusHints: {
          DRAFT: '草稿 — 僅在管理後台顯示。',
          PUBLISHED: '已發布 — 對學員公開顯示於課程目錄。',
          ARCHIVED: '已封存 — 從新報名目錄隱藏，保留歷史紀錄。',
        },
      },
      validation: {
        titleRequired: '請輸入課程名稱。',
        titleMin: '課程名稱至少需 3 個字元。',
        descriptionRequired: '請輸入課程簡介。',
        descriptionMin: '課程簡介至少需 10 個字元。',
        priceMin: '價格不可為負數，免費請填 0。',
        instructorRequired: '請選擇負責講師。',
        codeInvalid: '課程代碼僅允許英文字母、數字、點、底線或連字號。',
        imageUrlInvalid: '封面圖片需為有效的 http(s):// 網址或以 /images/ 開頭。',
      },
    },
    pagination: {
      summary: (from, to, total) => `顯示第 ${from}–${to} 筆，共 ${total} 門課程`,
      rowsPerPage: '每頁筆數',
      previous: '上一頁',
      next: '下一頁',
      pageOf: (page, totalPages) => `第 ${page} / ${totalPages} 頁`,
    },
    states: {
      emptyTitle: '尚未建立任何課程',
      emptyDescription: '建立第一門課程，開始規劃企業培訓內容。',
      noResultsTitle: '找不到符合條件的課程',
      noResultsDescription: '請嘗試調整搜尋關鍵字或重設篩選條件。',
      errorTitle: '無法載入課程清單',
      loadFailed: '無法載入課程清單。',
      instructorsLoadFailed: '無法載入講師清單。',
    },
    toasts: {
      created: title => `已建立課程「${title}」`,
      createFailed: '無法建立課程。',
      updated: '已更新課程',
      updateFailed: '無法儲存課程變更。',
      duplicated: title => `已複製為「${title}」（草稿）`,
      duplicateFailed: '無法複製課程。',
      statusUpdated: statusLabel => `課程狀態已更新為「${statusLabel}」`,
      statusUpdateFailed: '無法更新課程狀態。',
      deleted: '已刪除課程',
      deleteFailed: '無法刪除課程。',
    },
  },
};
