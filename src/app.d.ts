declare global {
	namespace App {
		interface Locals {
			user: import('$lib/server/auth').SignedInUser | null;
			locale: string;
		}
	}
}
export {};
