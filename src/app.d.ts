declare global {
	namespace App {
		interface Locals {
			user: { id: string; name: string; email: string; username: string; isAdmin: boolean; householdId: string; locale: string | null } | null;
			locale: string;
		}
	}
}
export {};
