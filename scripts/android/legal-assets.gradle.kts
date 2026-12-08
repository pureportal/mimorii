
apply(plugin = "com.github.jk1.dependency-license-report")

configure<com.github.jk1.license.LicenseReportExtension> {
    configurations = arrayOf("universalReleaseRuntimeClasspath")
    renderers = arrayOf<com.github.jk1.license.render.ReportRenderer>(
        com.github.jk1.license.render.TextReportRenderer("THIRD_PARTY_NOTICES_ANDROID.txt")
    )
}

abstract class PrepareLegalAssets : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NAME_ONLY)
    abstract val documents: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val outputDirectory: DirectoryProperty

    @TaskAction
    fun copyDocuments() {
        val legal = outputDirectory.dir("legal").get().asFile
        legal.mkdirs()
        documents.forEach { document ->
            if (!document.isFile) {
                throw GradleException("Missing $document. Run pnpm licenses:notices before packaging.")
            }
            document.copyTo(legal.resolve(document.name), overwrite = true)
        }
    }
}

val prepareLegalAssets = tasks.register<PrepareLegalAssets>("prepareLegalAssets") {
    dependsOn("generateLicenseReport")
    documents.from(
        rootProject.layout.projectDirectory.file("../../../../../THIRD_PARTY_NOTICES.md"),
        layout.buildDirectory.file("reports/dependency-license/THIRD_PARTY_NOTICES_ANDROID.txt")
    )
    outputDirectory.set(layout.buildDirectory.dir("generated/legal-assets"))
}

androidComponents {
    onVariants(selector().withBuildType("release")) { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(
            prepareLegalAssets,
            PrepareLegalAssets::outputDirectory
        )
    }
}
