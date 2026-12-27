// Route contract produced by parseRoute in utils/navigation.
export type AuthMode = 'login' | 'signup' | 'forgot';
export type AppView = 'home' | 'documents' | 'help' | 'settings' | 'eval';

interface RouteBase {
  path: string;
  params: URLSearchParams;
  hash: string;
}

export type Route =
  | (RouteBase & { name: 'landing' })
  | (RouteBase & { name: 'auth'; authMode: AuthMode })
  | (RouteBase & { name: 'reset' })
  | (RouteBase & { name: 'demo' })
  | (RouteBase & { name: 'app'; view: AppView; chatId: string | null })
  | (RouteBase & { name: 'not-found' });
