/** App URLs that are built from ids in more than one place. */

/** The page of a task, from its `<suite>/<task>` id. */
export function taskPath(taskId: string): string {
  const [suiteId, ...slug] = taskId.split('/');
  return `/suites/${suiteId}/tasks/${slug.join('/')}`;
}
