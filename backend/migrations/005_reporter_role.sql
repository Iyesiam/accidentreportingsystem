-- People who sign up to follow their reports were given HelpDesk's "customer"
-- role. Here they are reporters: the system role is renamed, its holders keep
-- it. (The tier underneath is still called "customer" in the code.)
UPDATE roles SET name = 'reporter' WHERE name = 'customer' AND is_system = 1;
