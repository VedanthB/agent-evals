const workflowLabels = {
  'family-contacts': 'Contact cleanup',
  'family-reconciliation': 'Reconciliation',
  'family-scheduling': 'Scheduling',
  'family-reporting': 'Pipeline reporting',
};

export function taskTagLabel(tag: string): string {
  return Object.hasOwn(workflowLabels, tag)
    ? workflowLabels[tag as keyof typeof workflowLabels]
    : tag;
}

export function taskMatches(
  task: { title: string; id: string; tags: string[] },
  term: string,
): boolean {
  return [task.title, task.id, ...task.tags.flatMap((tag) => [tag, taskTagLabel(tag)])].some(
    (value) => value.toLowerCase().includes(term),
  );
}
