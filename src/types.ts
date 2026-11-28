export const CATEGORIES = ['vegetables', 'staples', 'spices', 'liquids'] as const;

export type IngredientCategory = (typeof CATEGORIES)[number];

export interface Ingredient {
  name: string;
  category: IngredientCategory;
  amount?: string;
}

export const DISH_KINDS = ['main', 'soup', 'salad', 'sweet'] as const;

export type DishKind = (typeof DISH_KINDS)[number];

export const DISH_KIND_LABELS: Record<DishKind, string> = {
  main: 'طبخة رئيسية',
  soup: 'شوربة',
  salad: 'سلطة',
  sweet: 'حلو',
};

/** How the last cook of this dish turned out. Missing means she has not rated it. */
export const COOK_RATINGS = ['great', 'ok', 'improve'] as const;
export type CookRating = (typeof COOK_RATINGS)[number];

export interface Recipe {
  id: string;
  name: string;
  ingredients: Ingredient[];
  steps: string[];
  /**
   * Optional timer for each step, in seconds. Aligned with `steps`.
   * A missing entry or 0 means that step has no timer. Older saves have no array.
   */
  stepSeconds?: number[];
  photoUri?: string | null;
  /** Optional. Absent on older saved recipes until someone fills the form. */
  minutes?: number;
  servings?: number;
  kind?: DishKind;
  vegetarian?: boolean;
  /** Saved by the cook. Missing means not a favorite, including recipes from older versions. */
  favorite?: boolean;
  /** Last rating from وضع الطبخ. Missing on older saves and on dishes she has not rated. */
  rating?: CookRating;
  /** Present when the recipe was brought in from a link or a photo. Older saves omit it. */
  imported?: boolean;
  /** The page she imported from, when the source was a link. */
  sourceUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PantryItem {
  id: string;
  name: string;
  category: IngredientCategory;
  /** What the row shows. Piece items use a count such as «8 حبات». Rice, oil, and spices keep their own unit. */
  amount?: string;
  /** Whole pieces on hand. Missing means this row is not counted in حبات. */
  pieces?: number;
  /**
   * How many medium pieces are in one kilo, for this row only.
   * Missing uses the built-in table. The count already on the shelf does not change when this changes.
   */
  piecesPerKilo?: number;
  /** ISO time the item was added. Missing on data saved before this field existed. */
  addedAt?: string;
}

export interface PantryPatch {
  name?: string;
  amount?: string;
  category?: IngredientCategory;
  /** null clears a custom rate and returns to the built-in table. */
  piecesPerKilo?: number | null;
}

/** One cooked day. A second cook on the same date replaces the recipe and stays one check. */
export interface CookEntry {
  date: string;
  recipeId: string;
  recipeName: string;
}

export interface ShoppingItem {
  id: string;
  name: string;
  category: IngredientCategory;
  amount?: string;
  checked: boolean;
  createdAt: string;
  /** Why the item is on the list, such as لمقلوبة اليوم or أضفتيه إنتِ. Missing on older saves. */
  reason?: string;
}

/** Foods she asked the suggestions to avoid. The chip on الإعدادات uses these ids. */
export const ALLERGENS = ['nuts', 'dairy', 'gluten', 'eggs', 'sesame'] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  nuts: 'مكسرات',
  dairy: 'ألبان',
  gluten: 'قمح',
  eggs: 'بيض',
  sesame: 'سمسم',
};

export interface Settings {
  whatsappNumber: string;
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  /** JavaScript weekday, 0 Sunday through 6 Saturday. Missing on older saves means Thursday. */
  reminderWeekday: number;
  aiBaseUrl: string;
  aiModel: string;
  /** Saturday = 0 through Friday = 6. Missing on older saves means Saturday, the week the plan already uses. */
  weekStartsOn: number;
  /** Suggest vegetarian dishes only. */
  vegetarian: boolean;
  /** Push fried and heavy dishes down the list. */
  lightMeals: boolean;
  allergens: Allergen[];
  /** Dish or ingredient names she does not want suggested. */
  dislikes: string[];
  /** Suggest a recipe only when every ingredient is already in the fridge. */
  onHandOnly: boolean;
  /**
   * Whether she has passed the welcome screen.
   * Missing on an older save means she already uses the app, so the welcome stays hidden.
   */
  welcomeSeen: boolean;
  /**
   * How many days this week (Saturday–Friday) the cook wants to cook.
   * This is the plan frequency (مرة … يومياً) and the home caption's «من».
   * Default 3. The selected weekdays live in `planDays` and stay the same length.
   */
  weeklyGoal: number;
  /** Saturday = 0 through Friday = 6. Length matches `weeklyGoal`. */
  planDays: number[];
  /** People the week's meals are cooked for. Display only; recipe minutes stay as saved. */
  planPeople: number;
  /** Cook a double batch. Each planned day except Friday notes leftovers for the next day. */
  planDouble: boolean;
}

/**
 * A recipe assigned to one calendar day. Other weeks stay stored.
 * `manual: false` is an automatic suggestion. Missing or true means the cook chose it.
 */
export interface PlanSlot {
  date: string;
  recipeId: string;
  manual?: boolean;
}

export const GUEST_OCCASION_IDS = ['family', 'friends', 'birthday', 'iftar'] as const;
export type GuestOccasion = (typeof GUEST_OCCASION_IDS)[number];

export const GUEST_COURSE_IDS = ['main', 'vegetarian', 'salad', 'sweet'] as const;
export type GuestCourse = (typeof GUEST_COURSE_IDS)[number];

export interface GuestNote {
  id: string;
  kind: 'vegetarians' | 'children' | 'custom';
  label: string;
  count?: number;
}

/** One saved party. Menu ids point at the user's recipes; an empty slot means that course has no saved match. */
export interface GuestPlan {
  occasion: GuestOccasion;
  date: string;
  readyHour: number;
  readyMinute: number;
  guests: number;
  notes: GuestNote[];
  menu: Partial<Record<GuestCourse, string>>;
}

export interface AppData {
  recipes: Recipe[];
  pantry: PantryItem[];
  shopping: ShoppingItem[];
  settings: Settings;
  cookLog: CookEntry[];
  plan: PlanSlot[];
  guestPlan: GuestPlan;
  initialized: true;
}

export interface LinkedIngredient extends Ingredient {
  matched: boolean;
}

export interface IngredientLink {
  recipe: Recipe;
  have: LinkedIngredient[];
  missing: LinkedIngredient[];
  haveCount: number;
  total: number;
}

export interface DishSuggestion {
  recipe: Recipe;
  source: 'ai' | 'local';
  note?: string;
  /** True when every other option was already shown and the list started over. */
  wrapped?: boolean;
}

export const CATEGORY_LABELS: Record<IngredientCategory, string> = {
  vegetables: 'خضار',
  staples: 'مونة',
  spices: 'بهارات',
  liquids: 'سوائل',
};

export function defaultSettings(): Settings {
  return {
    whatsappNumber: '',
    reminderEnabled: false,
    reminderHour: 18,
    reminderMinute: 0,
    reminderWeekday: 4,
    aiBaseUrl: 'https://api.openai.com/v1',
    aiModel: 'gpt-4o-mini',
    weeklyGoal: 3,
    planDays: [1, 3, 6],
    planPeople: 4,
    planDouble: false,
    weekStartsOn: 0,
    vegetarian: false,
    lightMeals: false,
    allergens: [],
    dislikes: [],
    onHandOnly: false,
    welcomeSeen: false,
  };
}

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
