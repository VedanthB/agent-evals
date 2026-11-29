import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'overview',
    component: () => import('@/views/OverviewView.vue'),
    meta: { title: 'Overview' },
  },
  {
    path: '/experiments',
    name: 'experiments',
    component: () => import('@/views/ExperimentsView.vue'),
    meta: { title: 'Experiments' },
  },
  {
    path: '/experiments/new',
    name: 'experiment-new',
    component: () => import('@/views/NewExperimentView.vue'),
    meta: { title: 'Plan experiment' },
  },
  {
    path: '/experiments/:id',
    name: 'experiment',
    component: () => import('@/views/ExperimentView.vue'),
    props: true,
    meta: { title: 'Experiment' },
  },
  {
    path: '/runs/:id',
    name: 'run',
    component: () => import('@/views/RunView.vue'),
    props: true,
    meta: { title: 'Run' },
  },
  {
    path: '/configs',
    name: 'configs',
    component: () => import('@/views/ConfigsView.vue'),
    meta: { title: 'Agents' },
  },
  {
    path: '/configs/new',
    name: 'config-new',
    component: () => import('@/views/NewConfigView.vue'),
    meta: { title: 'New agent setup' },
  },
  {
    path: '/configs/:id',
    name: 'config',
    component: () => import('@/views/ConfigView.vue'),
    props: true,
    meta: { title: 'Agent setup' },
  },
  {
    path: '/suites',
    name: 'suites',
    component: () => import('@/views/SuitesView.vue'),
    meta: { title: 'Tasks' },
  },
  {
    path: '/suites/new-task',
    name: 'task-new',
    component: () => import('@/views/NewTaskView.vue'),
    meta: { title: 'Add task' },
  },
  {
    path: '/suites/create/suite',
    name: 'suite-new',
    component: () => import('@/views/NewSuiteView.vue'),
    meta: { title: 'Create suite' },
  },
  {
    path: '/suites/:id',
    name: 'suite',
    component: () => import('@/views/SuiteView.vue'),
    props: true,
    meta: { title: 'Suite' },
  },
  {
    path: '/suites/:suiteId/tasks/:taskSlug',
    name: 'task',
    component: () => import('@/views/TaskView.vue'),
    props: true,
    meta: { title: 'Task' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: 'Not found' },
  },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: (to, from, saved) => {
    if (saved) return saved;
    if (to.hash) return { el: to.hash };
    // Switching tabs or filters on the same page keeps the scroll position.
    if (to.path === from.path) return false;
    return { top: 0 };
  },
});

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : '';
  document.title = title ? `${title} · Agent Evals` : 'Agent Evals';
});

export default router;
