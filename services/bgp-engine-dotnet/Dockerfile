FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY NomadBgp.sln ./
COPY src/NomadBgp.Core/NomadBgp.Core.csproj src/NomadBgp.Core/
COPY src/NomadBgp.Api/NomadBgp.Api.csproj src/NomadBgp.Api/
COPY tests/NomadBgp.Tests/NomadBgp.Tests.csproj tests/NomadBgp.Tests/
RUN dotnet restore NomadBgp.sln

COPY src/ src/
COPY tests/ tests/
RUN dotnet test NomadBgp.sln -c Release --no-restore
RUN dotnet publish src/NomadBgp.Api/NomadBgp.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:5146
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 5146

COPY --from=build /app/publish ./
USER app
ENTRYPOINT ["dotnet", "NomadBgp.Api.dll"]
