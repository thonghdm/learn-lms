"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { LoadingOverlay, ProgressLoading } from "@/components/ui/loading";
import {
  classifyApiError,
  getLocalizedApiError,
  isCanceledError,
} from "@/lib/api-error";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useDirtyForm } from "@/hooks/useCourseBuilder";
import { generateCourseCode } from "@/lib/admin-course-builder";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AiWizardFinalizeRequest,
  AiWizardFinalizeResponse,
  AiWizardGenerateContentRequest,
  AiWizardGenerateContentResponse,
  AiWizardGenerateQuizRequest,
  AiWizardGenerateQuizResponse,
  AiWizardOutlineRequest,
  AiWizardOutlineResponse,
  AiWizardStatusResponse,
  AiWizardUsage,
  DraftGeneratedChapter,
  DraftOutlineChapter,
  DraftQuizQuestion,
} from "@/types/admin-ai-wizard";
import { WizardStepper } from "./WizardStepper";
import { WizardBanners } from "./WizardBanners";
import { SourceStep, type SourceStepValue } from "./SourceStep";
import { OutlineStep } from "./OutlineStep";
import { ContentStep } from "./ContentStep";
import { QuizStep } from "./QuizStep";
import { FinalizeStep, type FinalizeStepValue } from "./FinalizeStep";
import {
  newClientId,
  syncChaptersFromOutline,
  wizardError,
} from "./wizard-helpers";

const CODE_REGEX = /^[A-Za-z0-9._-]+$/;

export function AiCourseWizard() {
  const { t, locale } = useLocale();
  const w = t.aiWizard;
  const router = useRouter();

  const statusResource = useAdminResource<AiWizardStatusResponse>(
    "/admin/courses/ai-wizard/status",
  );
  const configured = Boolean(statusResource.data?.configured);

  const [step, setStep] = useState(1);
  const [maxReachedStep, setMaxReachedStep] = useState(1);
  const generatingLock = useRef(false);
  const [generating, setGenerating] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  const [source, setSource] = useState<SourceStepValue>(() => ({
    topic: "",
    sourceText: "",
    referenceMedia: [],
    difficulty: "INTERMEDIATE",
    primaryLanguage: locale,
    additionalLanguages: [],
    chapterCount: 5,
  }));

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [outlineChapters, setOutlineChapters] = useState<DraftOutlineChapter[]>(
    [],
  );

  const [stylePrompt, setStylePrompt] = useState("");
  const [detailLevel, setDetailLevel] =
    useState<AiWizardGenerateContentRequest["detailLevel"]>("STANDARD");
  const [chapters, setChapters] = useState<DraftGeneratedChapter[]>([]);

  const [questionCount, setQuestionCount] = useState(5);
  const [quizQuestions, setQuizQuestions] = useState<DraftQuizQuestion[]>([]);

  const [finalize, setFinalize] = useState<FinalizeStepValue>({
    imageUrl: "",
    code: "",
    status: "DRAFT",
    isPublic: false,
    enrollmentMode: "PUBLIC",
    tagIds: [],
  });

  const [usageLogIds, setUsageLogIds] = useState<string[]>([]);
  const [totalTokens, setTotalTokens] = useState(0);
  const [totalPoints, setTotalPoints] = useState(0);

  const dirty = Boolean(
    !completed &&
    (source.topic.trim() ||
      source.sourceText.trim() ||
      source.referenceMedia.length > 0 ||
      title.trim() ||
      description.trim() ||
      outlineChapters.length > 0 ||
      chapters.length > 0 ||
      quizQuestions.length > 0 ||
      finalize.imageUrl.trim() ||
      finalize.code.trim() ||
      finalize.tagIds.length > 0),
  );
  useDirtyForm(dirty);

  const goToStep = (next: number) => {
    if (busy) return;
    if (step === 2 && next >= 3) {
      setChapters((prev) => syncChaptersFromOutline(outlineChapters, prev));
    } else if (step === 3 && next <= 2 && chapters.length > 0) {
      setOutlineChapters(
        chapters.map((chapter) => ({
          clientId: chapter.clientId,
          title: chapter.title,
          summary: chapter.description,
          estimatedMinutes: chapter.minReadMinutes,
        })),
      );
    }
    setStep(next);
    setMaxReachedStep((prev) => Math.max(prev, next));
  };

  const recordUsage = (usage?: AiWizardUsage) => {
    if (!usage) return;
    if (usage.logId) {
      setUsageLogIds((prev) =>
        prev.includes(usage.logId) ? prev : [...prev, usage.logId],
      );
    }
    setTotalTokens((prev) => prev + (usage.totalTokens || 0));
    setTotalPoints((prev) => prev + (usage.points || 0));
  };

  const [finalizeUncertain, setFinalizeUncertain] = useState(false);
  const stableAutoCodeRef = useRef<string | null>(null);
  const generateAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      generateAbortRef.current?.abort();
    };
  }, []);

  const handleGenerateOutline = async () => {
    const effectiveTopic = source.topic.trim() || title.trim();
    if (!effectiveTopic) {
      toast.error(w.validation.topicRequired);
      return;
    }
    if (generatingLock.current || finalizing) return;
    generatingLock.current = true;
    setGenerating(true);
    const controller = new AbortController();
    generateAbortRef.current = controller;
    try {
      const payload: AiWizardOutlineRequest = {
        topic: effectiveTopic,
        sourceText: source.sourceText.trim() || undefined,
        mediaAssetIds: source.referenceMedia.length
          ? source.referenceMedia.map((asset) => asset.id)
          : undefined,
        difficulty: source.difficulty,
        primaryLanguage: source.primaryLanguage,
        additionalLanguages: source.additionalLanguages.length
          ? source.additionalLanguages
          : undefined,
        chapterCount: source.chapterCount,
      };
      const { data } = await api.post<AiWizardOutlineResponse>(
        "/admin/courses/ai-wizard/outline",
        payload,
        { signal: controller.signal },
      );
      const nextOutline: DraftOutlineChapter[] = data.outline.chapters.map(
        (chapter) => ({
          clientId: newClientId(),
          title: chapter.title,
          summary: chapter.summary,
          estimatedMinutes: Math.max(1, chapter.estimatedMinutes || 15),
        }),
      );
      setTitle(data.outline.title);
      setDescription(data.outline.description);
      setOutlineChapters(nextOutline);
      setChapters(syncChaptersFromOutline(nextOutline, []));
      recordUsage(data.usage);
      toast.success(w.toasts.outlineGenerated);
      setStep(2);
      setMaxReachedStep((prev) => Math.max(prev, 2));
    } catch (error) {
      if (!isCanceledError(error)) {
        toast.error(wizardError(error, t));
      }
    } finally {
      if (generateAbortRef.current === controller)
        generateAbortRef.current = null;
      generatingLock.current = false;
      setGenerating(false);
    }
  };

  const handleContinueManually = () => {
    if (busy) return;
    if (!title.trim() && source.topic.trim()) {
      setTitle(source.topic.trim());
    }
    if (outlineChapters.length === 0) {
      setOutlineChapters([
        {
          clientId: newClientId(),
          title: "",
          summary: "",
          estimatedMinutes: 15,
        },
      ]);
    }
    setStep(2);
    setMaxReachedStep((prev) => Math.max(prev, 2));
  };

  const handleOutlineNext = () => {
    if (busy) return;
    if (!title.trim()) {
      toast.error(w.validation.courseTitleRequired);
      return;
    }
    if (!description.trim()) {
      toast.error(w.validation.courseDescriptionRequired);
      return;
    }
    if (outlineChapters.length === 0) {
      toast.error(w.validation.chapterRequired);
      return;
    }
    if (outlineChapters.some((chapter) => !chapter.title.trim())) {
      toast.error(w.validation.chapterTitleRequired);
      return;
    }
    setChapters((prev) => syncChaptersFromOutline(outlineChapters, prev));
    setStep(3);
    setMaxReachedStep((prev) => Math.max(prev, 3));
  };

  const handleGenerateContent = async () => {
    if (!title.trim()) {
      toast.error(w.validation.courseTitleRequired);
      return;
    }
    const outlineSource = outlineChapters.length
      ? outlineChapters
      : chapters.map((ch) => ({
          clientId: ch.clientId,
          title: ch.title,
          summary: ch.description,
          estimatedMinutes: ch.minReadMinutes,
        }));
    if (outlineSource.length === 0) {
      toast.error(w.validation.chapterRequired);
      return;
    }

    if (generatingLock.current || finalizing) return;
    generatingLock.current = true;
    setGenerating(true);
    try {
      const payload: AiWizardGenerateContentRequest = {
        title: title.trim(),
        description: description.trim() || undefined,
        outline: outlineSource.map((item) => ({
          title: item.title.trim(),
          summary: item.summary.trim() || undefined,
          estimatedMinutes: item.estimatedMinutes,
        })),
        stylePrompt: stylePrompt.trim() || undefined,
        detailLevel,
        primaryLanguage: source.primaryLanguage,
      };
      const { data } = await api.post<AiWizardGenerateContentResponse>(
        "/admin/courses/ai-wizard/generate-content",
        payload,
      );
      const nextChapters: DraftGeneratedChapter[] = data.chapters.map(
        (chapter, index) => ({
          clientId: outlineSource[index]?.clientId ?? newClientId(),
          title: chapter.title,
          description: chapter.description ?? "",
          content: chapter.content ?? "",
          minReadMinutes: Math.max(1, chapter.minReadMinutes || 5),
          glossaryJson: Array.isArray(chapter.glossaryJson)
            ? chapter.glossaryJson
            : [],
        }),
      );
      setChapters(nextChapters);
      setOutlineChapters(
        nextChapters.map((chapter) => ({
          clientId: chapter.clientId,
          title: chapter.title,
          summary: chapter.description,
          estimatedMinutes: chapter.minReadMinutes,
        })),
      );
      recordUsage(data.usage);
      toast.success(w.toasts.contentGenerated);
    } catch (error) {
      toast.error(wizardError(error, t));
    } finally {
      generatingLock.current = false;
      setGenerating(false);
    }
  };

  const handleContentNext = () => {
    if (busy) return;
    if (chapters.length === 0) {
      toast.error(w.validation.chapterRequired);
      return;
    }
    if (chapters.some((chapter) => !chapter.title.trim())) {
      toast.error(w.validation.chapterTitleRequired);
      return;
    }
    if (chapters.some((chapter) => !chapter.content.trim())) {
      toast.error(w.validation.chapterContentRequired);
      return;
    }
    setStep(4);
    setMaxReachedStep((prev) => Math.max(prev, 4));
  };

  const handleGenerateQuiz = async () => {
    if (
      chapters.length === 0 ||
      chapters.some((chapter) => !chapter.content.trim())
    ) {
      toast.error(w.validation.chapterContentRequired);
      return;
    }
    if (generatingLock.current || finalizing) return;
    generatingLock.current = true;
    setGenerating(true);
    try {
      const payload: AiWizardGenerateQuizRequest = {
        title: title.trim(),
        chapters: chapters.map((chapter) => ({
          title: chapter.title.trim(),
          content: chapter.content.trim(),
        })),
        questionCount,
        primaryLanguage: source.primaryLanguage,
      };
      const { data } = await api.post<AiWizardGenerateQuizResponse>(
        "/admin/courses/ai-wizard/generate-quiz",
        payload,
      );
      const nextQuestions: DraftQuizQuestion[] = data.questions.map((item) => {
        const opts =
          Array.isArray(item.options) && item.options.length >= 2
            ? item.options
            : ["", "", "", ""];
        const safeCorrect =
          item.correctIndex >= 0 && item.correctIndex < opts.length
            ? item.correctIndex
            : 0;
        return {
          clientId: newClientId(),
          question: item.question ?? "",
          options: opts,
          correctIndex: safeCorrect,
          explanation: item.explanation ?? "",
        };
      });
      setQuizQuestions(nextQuestions);
      recordUsage(data.usage);
      toast.success(w.toasts.quizGenerated(nextQuestions.length));
    } catch (error) {
      toast.error(wizardError(error, t));
    } finally {
      generatingLock.current = false;
      setGenerating(false);
    }
  };

  const validateQuizQuestions = () => {
    for (const item of quizQuestions) {
      if (
        !item.question.trim() ||
        item.options.length < 2 ||
        item.options.some((opt) => !opt.trim()) ||
        item.correctIndex < 0 ||
        item.correctIndex >= item.options.length
      ) {
        return false;
      }
    }
    return true;
  };

  const handleQuizNext = () => {
    if (busy) return;
    if (!validateQuizQuestions()) {
      toast.error(w.validation.quizInvalid);
      return;
    }
    setStep(5);
    setMaxReachedStep((prev) => Math.max(prev, 5));
  };

  const { pending: finalizing, run: finalizeCourse } = useSafeMutation(
    async () => {
      const payload: AiWizardFinalizeRequest = {
        title: title.trim(),
        code:
          finalize.code.trim() ||
          (stableAutoCodeRef.current ??= generateCourseCode()),
        description: description.trim(),
        imageUrl: finalize.imageUrl.trim() || undefined,
        primaryLanguage: source.primaryLanguage,
        enrollmentMode: finalize.enrollmentMode,
        status: finalize.status,
        isPublic: finalize.status === "PUBLISHED" ? finalize.isPublic : false,
        tagIds: finalize.tagIds.length ? finalize.tagIds : undefined,
        chapters: chapters.map((chapter) => ({
          title: chapter.title.trim(),
          description: chapter.description.trim() || undefined,
          content: chapter.content.trim(),
          minReadMinutes: chapter.minReadMinutes,
          glossaryJson: chapter.glossaryJson
            .filter((entry) => entry.term.trim().length > 0)
            .map((entry) => ({
              term: entry.term.trim(),
              definition: entry.definition.trim(),
            })),
        })),
        quizQuestions: quizQuestions.length
          ? quizQuestions.map((item) => ({
              question: item.question.trim(),
              options: item.options.map((opt) => opt.trim()),
              correctIndex: item.correctIndex,
              explanation: item.explanation.trim() || undefined,
            }))
          : undefined,
        usageLogIds: usageLogIds.length ? usageLogIds : undefined,
      };
      const res = await api.post<AiWizardFinalizeResponse>(
        "/admin/courses/ai-wizard/finalize",
        payload,
      );
      setCompleted(true);
      toast.success(w.toasts.created(res.data.title));
      router.replace(`/admin/courses/${res.data.id}`);
    },
    { keepPendingOnSuccess: true },
  );
  const busy = generating || finalizing;

  const handleFinalize = async () => {
    if (generatingLock.current) return;
    if (!title.trim()) {
      toast.error(w.validation.courseTitleRequired);
      return;
    }
    if (!description.trim()) {
      toast.error(w.validation.courseDescriptionRequired);
      return;
    }
    if (
      chapters.length === 0 ||
      chapters.some((ch) => !ch.title.trim() || !ch.content.trim())
    ) {
      toast.error(w.validation.chapterContentRequired);
      return;
    }
    if (!validateQuizQuestions()) {
      toast.error(w.validation.quizInvalid);
      return;
    }
    if (
      finalize.imageUrl.trim() &&
      !IMAGE_URL_REGEX.test(finalize.imageUrl.trim())
    ) {
      toast.error(t.courses.modal.validation.imageUrlInvalid);
      return;
    }
    if (finalize.code.trim() && !CODE_REGEX.test(finalize.code.trim())) {
      toast.error(t.courses.modal.validation.codeInvalid);
      return;
    }

    try {
      setFinalizeUncertain(false);
      await finalizeCourse();
    } catch (error) {
      toast.error(
        getLocalizedApiError(error, t, { isCriticalNonIdempotent: true }),
      );
      if (classifyApiError(error).isUncertainOutcome) {
        setFinalizeUncertain(true);
      }
    }
  };

  return (
    <div className="space-y-5">
      <LoadingOverlay
        open={finalizing}
        scope="fullscreen"
        blocking
        label={t.common.loading.saving}
      />
      {generating && <ProgressLoading indeterminate />}
      {finalizeUncertain ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span>{t.courseBuilder.wizardFinalizeUncertain}</span>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/courses">
              {t.courseBuilder.wizardCheckCourses}
            </Link>
          </Button>
        </div>
      ) : null}
      <Button asChild variant="ghost">
        <Link
          href="/admin/courses"
          aria-disabled={busy || undefined}
          className={busy ? "pointer-events-none opacity-50" : undefined}
          onClick={(e) => {
            if (busy) {
              e.preventDefault();
              return;
            }
            if (dirty) {
              e.preventDefault();
              setPendingLeave(() => () => router.push("/admin/courses"));
            }
          }}
        >
          {t.courseBuilder.backToCourses}
        </Link>
      </Button>

      <AdminPageHeader title={w.page.title} description={w.page.description} />

      <WizardBanners
        status={statusResource.data}
        statusLoading={statusResource.loading}
        statusError={statusResource.error}
        onRetryStatus={statusResource.reload}
        totalTokens={totalTokens}
        totalPoints={totalPoints}
      />

      <WizardStepper
        step={step}
        maxReachedStep={maxReachedStep}
        busy={busy}
        onStepSelect={goToStep}
      />

      {step === 1 ? (
        <SourceStep
          value={source}
          onChange={setSource}
          configured={configured}
          busy={busy}
          onGenerateOutline={handleGenerateOutline}
          onContinueManually={handleContinueManually}
        />
      ) : null}

      {step === 2 ? (
        <OutlineStep
          title={title}
          description={description}
          chapters={outlineChapters}
          configured={configured}
          busy={busy}
          onTitleChange={setTitle}
          onDescriptionChange={setDescription}
          onChaptersChange={setOutlineChapters}
          onRegenerate={handleGenerateOutline}
          onBack={() => goToStep(1)}
          onNext={handleOutlineNext}
        />
      ) : null}

      {step === 3 ? (
        <ContentStep
          stylePrompt={stylePrompt}
          detailLevel={detailLevel}
          chapters={chapters}
          configured={configured}
          busy={busy}
          onStylePromptChange={setStylePrompt}
          onDetailLevelChange={setDetailLevel}
          onChaptersChange={setChapters}
          onGenerateContent={handleGenerateContent}
          onBack={() => goToStep(2)}
          onNext={handleContentNext}
        />
      ) : null}

      {step === 4 ? (
        <QuizStep
          questionCount={questionCount}
          questions={quizQuestions}
          configured={configured}
          busy={busy}
          onQuestionCountChange={setQuestionCount}
          onQuestionsChange={setQuizQuestions}
          onGenerateQuiz={handleGenerateQuiz}
          onBack={() => goToStep(3)}
          onNext={handleQuizNext}
        />
      ) : null}

      {step === 5 ? (
        <FinalizeStep
          title={title}
          description={description}
          chapterCount={chapters.length}
          questionCount={quizQuestions.length}
          totalTokens={totalTokens}
          totalPoints={totalPoints}
          value={finalize}
          onChange={setFinalize}
          busy={busy}
          onBack={() => goToStep(4)}
          onSubmit={handleFinalize}
        />
      ) : null}

      <ConfirmActionDialog
        open={pendingLeave !== null}
        onOpenChange={(open) => !open && setPendingLeave(null)}
        title={t.courseBuilder.unsavedTitle}
        description={t.courseBuilder.unsavedHint}
        confirmLabel={t.courseBuilder.discard}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          setCompleted(true);
          pendingLeave?.();
        }}
      />
    </div>
  );
}
