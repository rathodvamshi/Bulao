-- Support custom business category label when org_type = 'other'
ALTER TABLE organizations ADD COLUMN custom_org_type TEXT;
