type Answers = {
  isOnboardingComplete?: boolean;
  serviceCategories?: string[];
  locations?: string[];
  availability?: string | null;
};

/** Done means the answers are there. The last set-up screen can be reached without giving any (UNI-4253). */
export const contractorAnswersComplete = (answers: Answers | null | undefined): boolean =>
  Boolean(
    answers?.isOnboardingComplete &&
      answers.serviceCategories?.length &&
      answers.locations?.length &&
      answers.availability,
  );
