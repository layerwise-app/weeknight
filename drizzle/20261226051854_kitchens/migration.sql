CREATE TABLE `daily_count` (
	`key` text NOT NULL,
	`day` text NOT NULL,
	`count` integer NOT NULL,
	CONSTRAINT `daily_count_pk` PRIMARY KEY(`key`, `day`)
);
--> statement-breakpoint
CREATE TABLE `ingredient` (
	`kitchen_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`position` integer NOT NULL,
	`line` text NOT NULL,
	`item` text NOT NULL,
	`known` text,
	`grams` integer,
	CONSTRAINT `ingredient_pk` PRIMARY KEY(`kitchen_id`, `recipe_id`, `position`),
	CONSTRAINT `fk_ingredient_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `invitation` (
	`id` text PRIMARY KEY,
	`kitchen_id` text NOT NULL,
	`token_hash` text NOT NULL UNIQUE,
	`email` text,
	`created_by` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`used_by` text,
	CONSTRAINT `fk_invitation_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_invitation_created_by_user_id_fk` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `kitchen` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`owner_id` text NOT NULL,
	`seq` integer DEFAULT 0 NOT NULL,
	`calendar_token` text NOT NULL UNIQUE,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_kitchen_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `list_item` (
	`kitchen_id` text NOT NULL,
	`id` text NOT NULL,
	`seq` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`aisle` text NOT NULL,
	`manual` integer NOT NULL,
	`dates` text NOT NULL,
	`done` integer NOT NULL,
	CONSTRAINT `list_item_pk` PRIMARY KEY(`kitchen_id`, `id`),
	CONSTRAINT `fk_list_item_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `member` (
	`kitchen_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`joined_at` integer NOT NULL,
	CONSTRAINT `member_pk` PRIMARY KEY(`kitchen_id`, `user_id`),
	CONSTRAINT `fk_member_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_member_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `pantry_item` (
	`kitchen_id` text NOT NULL,
	`id` text NOT NULL,
	`seq` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`always` integer NOT NULL,
	CONSTRAINT `pantry_item_pk` PRIMARY KEY(`kitchen_id`, `id`),
	CONSTRAINT `fk_pantry_item_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `photo` (
	`id` text PRIMARY KEY,
	`kitchen_id` text NOT NULL,
	`storage_key` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_photo_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `plan` (
	`kitchen_id` text NOT NULL,
	`id` text NOT NULL,
	`seq` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`date` text NOT NULL,
	`meal` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`recipe_ids` text NOT NULL,
	`label` text NOT NULL,
	`servings` integer,
	`ready_at` text,
	`moved_from` text,
	`shop` integer NOT NULL,
	CONSTRAINT `plan_pk` PRIMARY KEY(`kitchen_id`, `id`),
	CONSTRAINT `fk_plan_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe` (
	`kitchen_id` text NOT NULL,
	`id` text NOT NULL,
	`seq` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`text` text NOT NULL,
	`title` text NOT NULL,
	`servings` integer NOT NULL,
	`makes` text,
	`tags` text NOT NULL,
	`source_name` text,
	`source_url` text,
	`photo` text,
	`created_at` integer NOT NULL,
	`text_seq` integer NOT NULL,
	`version_of` text,
	`version_by` text,
	`share_token` text,
	CONSTRAINT `recipe_pk` PRIMARY KEY(`kitchen_id`, `id`),
	CONSTRAINT `fk_recipe_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_log` (
	`kitchen_id` text NOT NULL,
	`id` text NOT NULL,
	`seq` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`recipe_id` text NOT NULL,
	`kind` text NOT NULL,
	`who` text NOT NULL,
	`stars` integer NOT NULL,
	`text` text NOT NULL,
	`date` text NOT NULL,
	CONSTRAINT `recipe_log_pk` PRIMARY KEY(`kitchen_id`, `id`),
	CONSTRAINT `fk_recipe_log_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `step` (
	`kitchen_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`position` integer NOT NULL,
	`line` text NOT NULL,
	`lane` text NOT NULL,
	`minutes` integer NOT NULL,
	`hands` integer NOT NULL,
	CONSTRAINT `step_pk` PRIMARY KEY(`kitchen_id`, `recipe_id`, `position`),
	CONSTRAINT `fk_step_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `store` (
	`kitchen_id` text NOT NULL,
	`id` text NOT NULL,
	`seq` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`aisles` text NOT NULL,
	`people` text NOT NULL,
	`units` text NOT NULL,
	`dinner_time` text NOT NULL,
	`servings` integer NOT NULL,
	`all_meals` integer NOT NULL,
	CONSTRAINT `store_pk` PRIMARY KEY(`kitchen_id`, `id`),
	CONSTRAINT `fk_store_kitchen_id_kitchen_id_fk` FOREIGN KEY (`kitchen_id`) REFERENCES `kitchen`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `invitation_kitchen_idx` ON `invitation` (`kitchen_id`);--> statement-breakpoint
CREATE INDEX `list_item_seq_idx` ON `list_item` (`kitchen_id`,`seq`);--> statement-breakpoint
CREATE INDEX `member_user_idx` ON `member` (`user_id`);--> statement-breakpoint
CREATE INDEX `pantry_item_seq_idx` ON `pantry_item` (`kitchen_id`,`seq`);--> statement-breakpoint
CREATE INDEX `photo_kitchen_idx` ON `photo` (`kitchen_id`);--> statement-breakpoint
CREATE INDEX `plan_seq_idx` ON `plan` (`kitchen_id`,`seq`);--> statement-breakpoint
CREATE INDEX `recipe_seq_idx` ON `recipe` (`kitchen_id`,`seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `recipe_share_idx` ON `recipe` (`share_token`);--> statement-breakpoint
CREATE INDEX `recipe_log_seq_idx` ON `recipe_log` (`kitchen_id`,`seq`);--> statement-breakpoint
CREATE INDEX `store_seq_idx` ON `store` (`kitchen_id`,`seq`);