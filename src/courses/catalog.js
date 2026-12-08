const institutionSelect = {
  id: true,
  slug: true,
  name: true,
  emailDomain: true,
  catalogYear: true,
  catalogScope: true,
  catalogUrl: true
};

function getEmailDomain(email) {
  if (typeof email !== "string") {
    return null;
  }
  const match = email.trim().toLowerCase().match(/^[^@\s]+@([^@\s]+)$/);
  return match ? match[1] : null;
}

async function findInstitutionByEmail(prisma, email) {
  const emailDomain = getEmailDomain(email);
  if (!emailDomain) {
    return null;
  }
  return prisma.institution.findUnique({
    where: { emailDomain },
    select: institutionSelect
  });
}

function normalizeSchoolName(name) {
  return typeof name === "string"
    ? name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    : "";
}

async function findInstitutionForUser(prisma, user) {
  const institution = await findInstitutionByEmail(prisma, user.email);
  if (institution || user.role !== "teacher" || !user.profile?.school) {
    return institution;
  }

  const schoolName = normalizeSchoolName(user.profile.school);
  const aliases = new Map([
    ["unc charlotte", "unc-charlotte"],
    ["uncc", "unc-charlotte"]
  ]);
  const slug = aliases.get(schoolName);
  if (slug) {
    return prisma.institution.findUnique({
      where: { slug },
      select: institutionSelect
    });
  }

  const institutions = await prisma.institution.findMany({ select: institutionSelect });
  return institutions.find((item) => normalizeSchoolName(item.name) === schoolName) || null;
}

function catalogSummary(institution) {
  if (!institution) {
    return null;
  }
  return {
    name: institution.name,
    emailDomain: institution.emailDomain,
    catalogYear: institution.catalogYear,
    scope: institution.catalogScope,
    sourceUrl: institution.catalogUrl
  };
}

module.exports = {
  catalogSummary,
  findInstitutionByEmail,
  findInstitutionForUser,
  getEmailDomain
};
