ALTER TABLE `comment` ADD `parent_id` text REFERENCES comment(id) ON DELETE cascade;
